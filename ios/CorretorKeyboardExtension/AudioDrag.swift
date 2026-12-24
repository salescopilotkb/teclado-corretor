import UIKit
import UniformTypeIdentifiers
import os

/**
 * AudioDrag — segurar o áudio e arrastar para dentro da conversa.
 * ---------------------------------------------------------------------------
 * O WhatsApp não cola nenhum formato de som. Arrastado, o áudio chega como ARQUIVO na conversa que já
 * está aberta: sem a folha de compartilhamento, sem escolher o app nem a pessoa.
 *
 * O download começa no toque, antes de o iPhone levantar o áudio, e o app da conversa espera por ele
 * depois de soltar.
 *
 * JS: src/keyboard/components/AudioDrag.tsx → requireNativeComponent('KeyconAudioDrag').
 */
@objc(KeyconAudioDragManager)
final class KeyconAudioDragManager: RCTViewManager {
    override func view() -> UIView! { AudioDragView(frame: .zero) }
}

final class AudioDragView: UIView, UIDragInteractionDelegate {
    @objc var url: NSString = "" { didSet { if url != oldValue { fetch = nil } } }
    @objc var name: NSString = ""
    private var fetch: AudioFetch?

    override init(frame: CGRect) {
        super.init(frame: frame)
        let drag = UIDragInteraction(delegate: self)
        drag.isEnabled = true
        addInteraction(drag)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:)") }

    /// O dedo encostou: adianta o download. Não fica com o toque.
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let hit = super.hitTest(point, with: event)
        if hit != nil, event?.type == .touches { prepare() }
        return hit
    }

    @discardableResult
    private func prepare() -> AudioFetch? {
        if let fetch = fetch, !fetch.failed { return fetch }
        guard let remote = URL(string: url as String) else { return nil }
        fetch = AudioFetch(remote, name: name as String)
        return fetch
    }

    func dragInteraction(_ interaction: UIDragInteraction, itemsForBeginning session: UIDragSession) -> [UIDragItem] {
        guard let fetch = prepare() else { return [] }
        let provider = NSItemProvider()
        provider.suggestedName = MediaPasteboard.fileName(name as String, or: "Audio")
        provider.registerFileRepresentation(forTypeIdentifier: fetch.type.identifier, fileOptions: [], visibility: .all) { done in
            fetch.whenReady { result in
                switch result {
                case .success(let file): done(file, false, nil)
                case .failure(let error): done(nil, false, error)
                }
            }
            return fetch.progress
        }
        let item = UIDragItem(itemProvider: provider)
        let title = name as String
        item.previewProvider = { UIDragPreview(view: AudioDragView.chip(title)) }
        return [item]
    }

    func dragInteraction(_ interaction: UIDragInteraction, session: UIDragSession, didEndWith operation: UIDropOperation) {
        AudioDragView.log.notice("audio solto: operacao \(operation.rawValue, privacy: .public)")
    }

    private static let log = Logger(subsystem: "com.keycon.app.keyboard", category: "audio-drag")

    /// O que vai junto com o dedo: o nome do áudio.
    private static func chip(_ title: String) -> UIView {
        let label = UILabel()
        label.text = "🎤  " + title
        label.font = .systemFont(ofSize: 15, weight: .semibold)
        label.textColor = .white
        label.sizeToFit()
        let box = UIView(frame: CGRect(x: 0, y: 0, width: min(label.bounds.width, 220) + 28, height: 44))
        box.backgroundColor = UIColor(red: 0.95, green: 0.42, blue: 0.33, alpha: 1)
        box.layer.cornerRadius = 12
        label.frame = box.bounds.insetBy(dx: 14, dy: 0)
        box.addSubview(label)
        return box
    }
}

/// O download de um áudio arrastado. O arquivo fica até o próximo arrasto: o app da conversa copia ao receber.
private final class AudioFetch {
    let type: UTType
    let progress: Progress
    private let lock = NSLock()
    private var result: Result<URL, Error>?
    private var waiting: [(Result<URL, Error>) -> Void] = []

    private static var root: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("keycon-audio-drag", isDirectory: true)
    }

    var failed: Bool {
        lock.lock()
        defer { lock.unlock() }
        switch result {
        case .none: return false
        case .failure: return true
        // Outro áudio tirou este do disco
        case .success(let file): return !FileManager.default.fileExists(atPath: file.path)
        }
    }

    init(_ remote: URL, name: String) {
        // Antes de o arquivo chegar só dá para saber o tipo pelo link; o gravador do KEYCON faz M4A
        let declared = MediaPasteboard.utType(mime: nil, url: remote)
        type = declared.conforms(to: .audio) && !declared.conforms(to: .mpeg4Audio) ? declared : MediaPasteboard.m4a
        progress = Progress(totalUnitCount: 1)
        try? FileManager.default.removeItem(at: AudioFetch.root)
        let task = URLSession.shared.downloadTask(with: remote) { [self] location, response, error in
            finish(Result { try AudioShare.keep(location, response, error, url: remote, name: name, in: AudioFetch.root) })
        }
        progress.addChild(task.progress, withPendingUnitCount: 1)
        // Ao soltar, o app da conversa pode esconder o teclado: pede ao iPhone para terminar o download
        ProcessInfo.processInfo.performExpiringActivity(withReason: "audio") { [weak self] expired in
            guard !expired, let self = self else { return }
            let done = DispatchSemaphore(value: 0)
            self.whenReady { _ in done.signal() }
            _ = done.wait(timeout: .now() + 25)
        }
        task.resume()
    }

    func whenReady(_ block: @escaping (Result<URL, Error>) -> Void) {
        lock.lock()
        let ready = result
        if ready == nil { waiting.append(block) }
        lock.unlock()
        if let ready = ready { block(ready) }
    }

    private func finish(_ result: Result<URL, Error>) {
        lock.lock()
        self.result = result
        let blocks = waiting
        waiting = []
        lock.unlock()
        blocks.forEach { $0(result) }
    }
}
