import AVFoundation
import CryptoKit
import UIKit

/// O papel do WhatsApp no laboratório: um campo de mensagem que aceita colar vídeo e mostra
/// exatamente o que chegou.
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = HostController()
        window?.makeKeyAndVisible()
        return true
    }
}

final class PasteField: UITextView {
    var onPaste: (() -> Void)?

    override func canPerformAction(_ action: Selector, withSender sender: Any?) -> Bool {
        action == #selector(paste(_:)) || super.canPerformAction(action, withSender: sender)
    }

    override func paste(_ sender: Any?) { onPaste?() }
}

final class HostController: UIViewController {
    private let state = UILabel(), alive = UILabel()
    private let field = PasteField()
    private var index = -1
    private var waiting = false
    /// O processo do teclado que vai fechar (die, kill)
    private var closing: Int?
    private var pastes = 0

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        for name in ["lab-alive.json", "lab-command.json", "lab-result.json", "lab-started.json", "lab-stopped.json"] {
            try? FileManager.default.removeItem(at: Lab.file(name))
        }
        for (label, id) in [(state, "estado"), (alive, "vivo")] {
            label.accessibilityIdentifier = id
            label.numberOfLines = 0
            label.font = .systemFont(ofSize: 13)
            label.text = "-"
        }
        field.accessibilityIdentifier = "campo"
        field.font = .systemFont(ofSize: 18)
        field.layer.borderWidth = 1
        field.autocorrectionType = .no
        field.onPaste = { [weak self] in self?.pasted() }
        field.heightAnchor.constraint(equalToConstant: 70).isActive = true
        let next = button("proximo") { [weak self] in self?.next() }
        let close = button("fechar") { [weak self] in self?.field.resignFirstResponder() }
        let row = UIStackView(arrangedSubviews: [next, close])
        row.distribution = .fillEqually
        let stack = UIStackView(arrangedSubviews: [row, alive, field, state])
        stack.axis = .vertical
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 8),
            stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 16),
            stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -16),
        ])
        Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in self?.tick() }
    }

    private func button(_ title: String, _ action: @escaping () -> Void) -> UIButton {
        let button = UIButton(type: .system, primaryAction: UIAction(title: title) { _ in action() })
        button.accessibilityIdentifier = title
        return button
    }

    private func next() {
        index += 1
        guard index < Lab.cases.count else { state.text = "fim"; return }
        let test = Lab.cases[index]
        state.text = "rodando \(test.id)"
        if test.action == "app" {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
                self.state.text = "copiado \(test.id)|\(Lab.rawCopy(test.files[0], test.mode))|pelo app do laboratório"
            }
            return
        }
        waiting = true
        Lab.write("lab-command.json", [
            "id": test.id, "action": test.action, "files": test.files, "limitMB": test.limitMB, "mode": test.mode,
            "falhas": ["teclado": test.noKeyboard, "iphone": test.noPhone, "livreMB": test.freeMB, "tardia": test.late, "fora": test.refusesAway],
        ])
        // O teclado que fechou não responde
        if ["die", "kill"].contains(test.action) {
            waiting = false
            closing = Lab.read("lab-alive.json")?["pid"] as? Int ?? 0
        }
    }

    private func tick() {
        let beat = Lab.read("lab-alive.json")
        let age = Date().timeIntervalSince1970 - (beat?["at"] as? Double ?? 0)
        let pid = beat?["pid"] as? Int ?? 0, full = beat?["full"] as? Bool ?? false
        let stops = Lab.read("lab-stopped.json")?["count"] as? Int ?? 0
        alive.text = (age < 2 ? "vivo \(pid)" : "parado") + " avisos: \(stops) acesso total: \(full) \(beat?["trips"] ?? "")"
        // Fechou: parou de dar sinal (o Mac da CI às vezes para uns segundos), ou o iPhone já abriu outro no lugar
        if let old = closing, age > 15 || pid != old {
            closing = nil
            state.text = "copiado \(Lab.cases[index].id)|teclado fechado"
        }
        guard waiting, let result = Lab.read("lab-result.json"), result["id"] as? String == Lab.cases[index].id else { return }
        waiting = false
        func text(_ key: String) -> String { "\(result[key] ?? "?")" }
        state.text = "copiado \(Lab.cases[index].id)|\(text("message"))|\(text("seconds")) s|memória \(text("baseMB")) → \(text("peakMB")) MB|parou \(text("stall")) s"
            + "|\(text("phases"))|\(text("items")) x \(text("types"))|pedaços no disco: \(text("loose"))|formas: \(text("steps"))"
    }

    // MARK: Colar

    private func pasted() {
        pastes += 1
        // Sem pedido do laboratório (o teclado do KEYCON de verdade): vale a ordem
        let id = index >= 0 && index < Lab.cases.count ? Lab.cases[index].id : "#\(pastes)"
        state.text = "colando \(id)"
        let board = UIPasteboard.general
        let types = board.types
        let isMovie = board.contains(pasteboardTypes: ["public.movie"])
        let start = Date()
        var parts: [String] = []
        let group = DispatchGroup()
        for provider in board.itemProviders {
            guard let type = provider.registeredTypeIdentifiers.first else { continue }
            group.enter()
            provider.loadFileRepresentation(forTypeIdentifier: type) { file, error in
                // O arquivo some quando esta função termina
                let text = file.map(self.describe) ?? "ERRO \((error as NSError?)?.domain ?? "?") \((error as NSError?)?.code ?? 0)"
                DispatchQueue.main.async {
                    parts.append(text)
                    group.leave()
                }
            }
        }
        group.notify(queue: .main) {
            let asFile = Date().timeIntervalSince(start)
            let again = Date()
            let bytes = types.first.flatMap { board.data(forPasteboardType: $0) }?.count ?? -1
            self.state.text = "colado \(id)|\(parts.isEmpty ? "NADA" : parts.joined(separator: " + "))|\(String(format: "%.1f", asFile)) s"
                + "|como dados: \(bytes) em \(String(format: "%.1f", Date().timeIntervalSince(again))) s|aceita movie: \(isMovie)"
        }
    }

    private func describe(_ file: URL) -> String {
        let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int) ?? 0
        var hash = SHA256()
        if let handle = try? FileHandle(forReadingFrom: file) {
            while true {
                let more: Bool = autoreleasepool {
                    guard let data = try? handle.read(upToCount: 4 << 20), !data.isEmpty else { return false }
                    hash.update(data: data)
                    return true
                }
                if !more { break }
            }
        }
        let sha = hash.finalize().prefix(6).map { String(format: "%02x", $0) }.joined()
        let asset = AVURLAsset(url: file)
        let video = asset.tracks(withMediaType: .video).first
        let shape = video.map { "\(Int($0.naturalSize.width))x\(Int($0.naturalSize.height))" } ?? "sem-imagem"
        return "\(file.lastPathComponent) \(size) sha=\(sha) \(String(format: "%.1f", asset.duration.seconds)) s \(shape) som=\(asset.tracks(withMediaType: .audio).count)"
    }
}
