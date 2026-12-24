import UIKit
import UniformTypeIdentifiers

/**
 * AudioShare — o áudio sai do teclado como ÁUDIO, encaminhado. A mesma folha manda
 * vários vídeos de uma vez (`open`).
 * ---------------------------------------------------------------------------
 * O WhatsApp não cola nenhum formato de som. Então o teclado baixa o arquivo e abre, por
 * cima dele mesmo, o compartilhamento do iPhone: a pessoa toca no WhatsApp (ou no contato
 * que o iPhone sugere), escolhe a conversa e envia. O app KEYCON não abre.
 *
 * Enquanto a folha está aberta o teclado fica alto: a tela do WhatsApp aparece dentro da
 * área do teclado, e na altura normal o botão de enviar fica para fora.
 */
enum AudioShare {
    /// A folha está aberta (KeyboardViewController.keyboardHeight usa a altura grande)
    static var isOpen: Bool { sheet != nil }
    private static weak var sheet: UIActivityViewController?
    private static var job: Job?

    /// Os downloads de um envio. Tudo na fila principal.
    private final class Job {
        var tasks: [URLSessionDownloadTask] = []
        var watchers: [NSKeyValueObservation] = []
        var files: [URL?]
        var finished = false
        let completion: (Error?) -> Void

        init(count: Int, completion: @escaping (Error?) -> Void) {
            files = Array(repeating: nil, count: count)
            self.completion = completion
        }

        func finish(_ error: Error?) {
            guard !finished else { return }
            finished = true
            watchers.removeAll()
            if error != nil { tasks.forEach { $0.cancel() } }
            if AudioShare.job === self { AudioShare.job = nil }
            completion(error)
        }
    }

    private static var root: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("keycon-audio", isDirectory: true)
    }

    /// Baixa os áudios e abre a folha. `completion` sem erro = a folha abriu.
    static func share(_ urls: [String], names: [String],
                      progress: @escaping MediaPasteboard.Progress, completion: @escaping (Error?) -> Void) {
        let remote = urls.compactMap { URL(string: $0) }
        guard !remote.isEmpty, remote.count == urls.count else { completion(MediaPasteboard.Failure.badUrl); return }
        cancel()
        close()
        // Os do envio anterior: o app escolhido já leu
        try? FileManager.default.removeItem(at: root)

        let job = Job(count: remote.count, completion: completion)
        self.job = job
        for (index, url) in remote.enumerated() {
            let name = index < names.count ? names[index] : ""
            let task = URLSession.shared.downloadTask(with: url) { location, response, error in
                // O arquivo some quando este bloco termina: guarda antes de trocar de fila
                let result = Result { voice(try keep(location, response, error, url: url, name: name, in: root)) }
                DispatchQueue.main.async {
                    guard !job.finished else { return }
                    switch result {
                    case .failure(let reason): job.finish(reason)
                    case .success(let file):
                        job.files[index] = file
                        let files = job.files.compactMap { $0 }
                        if files.count == remote.count { present(files, job) }
                    }
                }
            }
            job.tasks.append(task)
            job.watchers.append(task.progress.observe(\.fractionCompleted) { _, _ in
                DispatchQueue.main.async {
                    guard !job.finished else { return }
                    progress("download", job.tasks.reduce(0) { $0 + $1.progress.fractionCompleted } / Double(remote.count))
                }
            })
        }
        job.tasks.forEach { $0.resume() }
    }

    /// Botão Cancelar, enquanto baixa.
    static func cancel() { job?.finish(MediaPasteboard.Failure.cancelled) }

    /// O teclado saiu da tela: a folha dele não volta sozinha.
    static func close() {
        sheet?.dismiss(animated: false)
        sheet = nil
    }

    /// O áudio no formato das mensagens de voz: chega com a velocidade 1x/1,5x/2x. Se não der, o original.
    static func voice(_ file: URL) -> URL { KeyconVoiceNote.voiceNote(from: file) ?? file }

    /// Guarda o áudio com o nome do atalho e a extensão do formato (o WhatsApp olha o tipo).
    static func keep(_ location: URL?, _ response: URLResponse?, _ error: Error?, url: URL, name: String, in root: URL) throws -> URL {
        if let error = error as NSError? {
            throw error.code == NSFileWriteOutOfSpaceError || error.code == Int(ENOSPC) ? MediaPasteboard.Failure.noSpace : .download
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 200
        guard let location = location, (200..<300).contains(status) else { throw MediaPasteboard.Failure.download }
        let handle = try FileHandle(forReadingFrom: location)
        defer { try? handle.close() }
        let head = try handle.read(upToCount: 16) ?? Data()
        let declared = MediaPasteboard.utType(mime: response?.mimeType, url: url)
        guard let type = MediaPasteboard.detectType(head, declared: declared), type.conforms(to: .audio) else {
            throw MediaPasteboard.Failure.notAudio
        }
        let folder = root.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let target = folder.appendingPathComponent(MediaPasteboard.fileName(name, or: "Audio"))
            .appendingPathExtension(type.preferredFilenameExtension ?? "m4a")
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try FileManager.default.moveItem(at: location, to: target)
        } catch let error as NSError where error.code == NSFileWriteOutOfSpaceError {
            throw MediaPasteboard.Failure.noSpace
        }
        return target
    }

    private static func present(_ files: [URL], _ job: Job) {
        open(files) { job.finish($0) }
    }

    /// Abre a folha com arquivos já prontos: os áudios, ou vários vídeos de uma vez
    /// (MediaPasteboard.Together). `done` responde uma vez só; nil = a folha abriu.
    static func open(_ files: [URL], _ done: @escaping (Error?) -> Void) {
        var answered = false
        let answer: (Error?) -> Void = { error in
            guard !answered else { return }
            answered = true
            done(error)
        }
        // O teclado pode ter fechado (ou reaberto) enquanto baixava
        guard let vc = KeyboardViewController.shared, vc.viewIfLoaded?.window != nil, vc.presentedViewController == nil else {
            answer(MediaPasteboard.Failure.cancelled)
            return
        }
        let controller = UIActivityViewController(activityItems: files, applicationActivities: nil)
        // Só iPhone; num iPad (app de iPhone ampliado) a folha exige um ponto de partida
        controller.popoverPresentationController?.sourceView = vc.view
        controller.completionWithItemsHandler = { [weak controller, weak vc] activity, completed, _, _ in
            // Desistiu de um app da lista: a folha continua aberta para escolher outro
            if activity != nil, !completed, controller?.presentingViewController != nil { return }
            if sheet === controller { sheet = nil }
            vc?.refreshHeight()
        }
        sheet = controller
        vc.refreshHeight()
        vc.present(controller, animated: true) { answer(nil) }
        // O iPhone não abriu a folha: a pessoa vê o motivo e o próximo envio não fica preso
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak vc] in
            guard !answered else { return }
            close()
            vc?.refreshHeight()
            answer(MediaPasteboard.Failure.share)
        }
    }
}
