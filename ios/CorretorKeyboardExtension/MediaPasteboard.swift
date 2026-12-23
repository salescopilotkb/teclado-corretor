import UIKit
import ImageIO
import UniformTypeIdentifiers
import os

/**
 * MediaPasteboard — envio de fotos, vídeos e áudios pelo teclado do iPhone.
 * ---------------------------------------------------------------------------
 * A Apple não deixa um teclado colocar imagem no campo da conversa nem abrir
 * o compartilhamento. A saída: o teclado baixa o arquivo e COPIA (área de
 * transferência); a pessoa toca e segura no campo e escolhe "Colar".
 *
 * O "Colar" do campo só aparece quando o app da conversa aceita o TIPO que foi
 * copiado. Por isso o tipo é descoberto pelos primeiros bytes do arquivo (o
 * servidor às vezes diz "application/octet-stream", e sites mandam WebP/AVIF com
 * nome .jpg) e vai com os nomes que os apps procuram (o áudio m4a vai com os dois
 * nomes dele). Formato que nenhum app cola não é copiado: o teclado avisa o motivo.
 *
 * Vídeos (KeyconSmartVideo): o que já está pronto no App Group nem é baixado; o que
 * não serve ou passa do limite ganha uma versão otimizada. O app KEYCON nunca é
 * aberto por causa do tamanho.
 *
 * Memória: a extensão tem pouca (~50–70 MB) e passar disso fecha o teclado no meio
 * da cópia (o "Colar" não aparecia). O arquivo é baixado e lido do disco, a foto que
 * precisa virar JPEG é reduzida pelo ImageIO sem abrir inteira, e o arquivo grande é
 * entregue POR ARQUIVO (NSItemProvider): o iPhone copia do disco quando a pessoa cola,
 * sem passar pela memória do teclado.
 *
 * Precisa do Acesso Total (internet + área de transferência).
 */
enum MediaPasteboard {

    /// Até aqui o conteúdo vai na memória (e continua copiado mesmo se o teclado fechar);
    /// acima, por arquivo. Também depende da memória livre na hora (ver `write`).
    static let maxInMemoryBytes = 24 * 1024 * 1024
    /// Maior arquivo que os apps de conversa recebem (documento no WhatsApp: 2 GB).
    static let maxFileBytes: Int64 = 2 * 1024 * 1024 * 1024
    /// Foto convertida para JPEG: lado maior (os apps de conversa reduzem para menos que isso).
    static let maxImagePixels = 2560

    /// Andamento: "download" ou "optimize", de 0 a 1.
    typealias Progress = (_ phase: String, _ fraction: Double) -> Void

    enum Failure: LocalizedError {
        case noFullAccess
        case badUrl
        case download
        case tooBig
        case noSpace
        case unsupported
        case pasteboard
        case cancelled

        var errorDescription: String? {
            switch self {
            case .noFullAccess:
                return "Ligue o Acesso Total do KEYCON (Ajustes › Geral › Teclado › Teclados › KEYCON) para enviar arquivos pelo teclado."
            case .badUrl: return "Link do arquivo inválido."
            case .download: return "Não foi possível baixar o arquivo. Confira a internet."
            case .tooBig: return "Arquivo grande demais para enviar pelo teclado. Envie pelo app KEYCON."
            case .noSpace: return "Falta espaço no iPhone para preparar o vídeo."
            case .unsupported: return "Este formato de arquivo não pode ser colado na conversa."
            case .pasteboard: return "Não foi possível copiar o arquivo. Tente de novo."
            case .cancelled: return "Envio cancelado."
            }
        }
    }

    /// O que vai para a área de transferência.
    private enum Entry {
        /// Foto: { tipo: conteúdo } (um ou mais tipos)
        case data([String: Any], bytes: Int)
        /// Vídeo, áudio, documento: o arquivo no disco e os nomes do tipo dele
        case file(URL, types: [String], bytes: Int)

        var bytes: Int {
            switch self {
            case .data(_, let bytes), .file(_, _, let bytes): return bytes
            }
        }
    }

    /// Um envio: os downloads dele (para parar) e a pasta dos arquivos baixados.
    private final class Job {
        let folder: URL
        private let lock = NSLock()
        private var tasks: [URLSessionTask] = []
        private var stopped = false
        private var byPerson = false

        init() {
            folder = Job.root.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        }

        /// A pessoa tocou em Cancelar (e não um erro num dos arquivos)
        var isCancelled: Bool {
            lock.lock()
            defer { lock.unlock() }
            return byPerson
        }

        func add(_ task: URLSessionTask) {
            lock.lock()
            tasks.append(task)
            let late = stopped
            lock.unlock()
            if late { task.cancel() }
        }

        func stop(byPerson: Bool) {
            lock.lock()
            stopped = true
            self.byPerson = self.byPerson || byPerson
            let running = tasks
            tasks = []
            lock.unlock()
            running.forEach { $0.cancel() }
            KeyconSmartVideo.cancelAll()
        }

        /// Só os arquivos da última cópia que deu certo ficam no disco (ela pode ainda ser colada).
        func cleanUp(copied: Bool) {
            guard copied else {
                try? FileManager.default.removeItem(at: folder)
                return
            }
            let all = (try? FileManager.default.contentsOfDirectory(at: Job.root, includingPropertiesForKeys: nil)) ?? []
            for old in all where old.lastPathComponent != folder.lastPathComponent {
                try? FileManager.default.removeItem(at: old)
            }
        }

        private static var root: URL {
            FileManager.default.temporaryDirectory.appendingPathComponent("keycon-paste", isDirectory: true)
        }
    }

    /// O andamento de todos os arquivos juntos (a média), para a porcentagem não ficar pulando.
    private final class Meter {
        private let report: Progress?
        private let lock = NSLock()
        private var downloads: [Double]
        private var optimizes: [Double]
        private var last = ("", -1.0)

        init(count: Int, report: Progress?) {
            self.report = report
            downloads = Array(repeating: 0, count: count)
            optimizes = Array(repeating: 0, count: count)
        }

        func update(_ index: Int, _ phase: String, _ fraction: Double) {
            lock.lock()
            if phase == "download" {
                downloads[index] = fraction
            } else {
                downloads[index] = 1
                optimizes[index] = fraction
            }
            let downloading = downloads.contains { $0 < 1 }
            let values = downloading ? downloads : optimizes
            let now = (downloading ? "download" : "optimize", values.reduce(0, +) / Double(values.count))
            let changed = now.0 != last.0 || abs(now.1 - last.1) >= 0.01
            if changed { last = now }
            lock.unlock()
            if changed { report?(now.0, now.1) }
        }

        func done(_ index: Int) {
            lock.lock()
            downloads[index] = 1
            optimizes[index] = 1
            lock.unlock()
        }
    }

    /// O envio em andamento (na fila principal).
    private static var current: Job?

    /// Botão Cancelar: para os downloads e a preparação do vídeo.
    static func cancel() {
        current?.stop(byPerson: true)
    }

    /// Baixa os arquivos e põe todos na área de transferência (um item por arquivo).
    /// `original`: os bytes como estão, sem otimizar ("como arquivo").
    static func copy(_ urls: [String], original: Bool = false, progress: Progress? = nil,
                     completion: @escaping (Result<Void, Error>) -> Void) {
        let parsed = urls.compactMap { URL(string: $0) }
        guard !parsed.isEmpty, parsed.count == urls.count else {
            completion(.failure(Failure.badUrl))
            return
        }
        let job = Job()
        current = job
        let meter = Meter(count: parsed.count, report: progress)
        var entries = [Entry?](repeating: nil, count: parsed.count)
        var failure: Error?
        let lock = NSLock()
        let group = DispatchGroup()

        for (index, url) in parsed.enumerated() {
            group.enter()
            let finish: (Result<Entry, Error>) -> Void = { result in
                var first = false
                lock.lock()
                switch result {
                case .success(let entry): entries[index] = entry
                case .failure(let error):
                    first = failure == nil
                    if first { failure = error }
                }
                lock.unlock()
                meter.done(index)
                // Um falhou: o envio não vai sair, então os outros nem terminam de baixar
                if first { job.stop(byPerson: false) }
                group.leave()
            }
            let report: Progress = { meter.update(index, $0, $1) }
            if !original {
                // Vídeo já preparado (pelo app ou num envio anterior): não baixa nem converte de novo
                if let ready = KeyconSmartVideo.readyFile(for: url) {
                    finish(.success(videoEntry(ready)))
                    continue
                }
                // Vídeo já baixado, de uma preparação que o iPhone interrompeu
                if let source = KeyconSmartVideo.keptSource(for: url) {
                    prepareVideo(source, url: url, progress: report, completion: finish)
                    continue
                }
            }
            download(url, job: job, original: original, progress: report) { result in
                switch result {
                case .failure(let error):
                    finish(.failure(error))
                case .success(let (file, response)):
                    entry(from: file, response: response, url: url, original: original, progress: report, completion: finish)
                }
            }
        }

        group.notify(queue: .main) {
            if current === job { current = nil }
            let result: Result<Void, Error>
            if job.isCancelled {
                result = .failure(Failure.cancelled)
            } else if let failure = failure {
                result = .failure(failure)
            } else {
                result = write(entries.compactMap { $0 })
            }
            if case .success = result { job.cleanUp(copied: true) } else { job.cleanUp(copied: false) }
            completion(result)
        }
    }

    // MARK: - Área de transferência

    /**
     * Na memória quando cabe com folga; por arquivo quando é grande. O ajuste "Modo de
     * cópia" (Configurações do teclado) força um dos dois, para comparar nos testes.
     */
    private static func write(_ entries: [Entry]) -> Result<Void, Error> {
        let board = UIPasteboard.general
        let before = board.changeCount
        let total = entries.reduce(0) { $0 + $1.bytes }
        // Quanto ainda cabe antes de o iPhone fechar o teclado (0 no simulador). Metade é a
        // folga: ao entregar o conteúdo, o iPhone faz cópias dele
        let available = Int(os_proc_available_memory())
        let fits = total <= maxInMemoryBytes && (available == 0 || total <= available / 2)
        let mode = KeyconSmartVideo.copyMode()

        let inMemory = mode == "data" || (mode == "auto" && fits)

        // Só neste iPhone: sem mandar dezenas de MB para o Mac e o iPad (Área de Transferência
        // Universal), o que atrasava o "Colar"
        if inMemory {
            var items: [[String: Any]] = []
            for entry in entries {
                switch entry {
                case .data(let item, _):
                    items.append(item)
                case .file(let url, let types, _):
                    // Lido direto do disco (mapeado), sem ocupar a memória da extensão
                    guard let data = try? Data(contentsOf: url, options: .alwaysMapped) else { return .failure(Failure.pasteboard) }
                    var item: [String: Any] = [:]
                    for type in types { item[type] = data }
                    items.append(item)
                }
            }
            board.setItems(items, options: [.localOnly: true])
        } else {
            board.setItemProviders(entries.map(provider(for:)), localOnly: true, expirationDate: nil)
        }
        // O iPhone guardou mesmo? (sem isso, a pessoa procuraria um "Colar" que não vem)
        let copied = board.changeCount != before && board.numberOfItems == entries.count
        KeyconSmartVideo.report([
            "step": "copy", "mode": inMemory ? "data" : "file", "count": entries.count, "size": total,
            "freeMB": available / 1_048_576, "ok": copied,
        ])
        return copied ? .success(()) : .failure(Failure.pasteboard)
    }

    /// Entrega o arquivo só quando a pessoa cola, direto do disco.
    private static func provider(for entry: Entry) -> NSItemProvider {
        let provider = NSItemProvider()
        switch entry {
        case .data(let item, _):
            for (type, value) in item {
                guard let data = value as? Data else { continue }
                provider.registerDataRepresentation(forTypeIdentifier: type, visibility: .all) { done in
                    done(data, nil)
                    return nil
                }
            }
        case .file(let url, let types, _):
            for type in types {
                provider.registerFileRepresentation(forTypeIdentifier: type, fileOptions: [], visibility: .all) { done in
                    done(url, false, nil)
                    return nil
                }
            }
        }
        return provider
    }

    // MARK: - Um arquivo

    /// Baixa para o disco (nunca para a memória), com o andamento.
    private static func download(_ url: URL, job: Job, original: Bool, progress: @escaping Progress,
                                 completion: @escaping (Result<(URL, URLResponse?), Error>) -> Void) {
        var request = URLRequest(url: url)
        // Sites e CDNs escolhem o formato pelo Accept: sem ele, mandam WebP/AVIF, que não colam
        request.setValue("image/jpeg,image/png,image/gif;q=0.9,video/*;q=0.9,audio/*;q=0.9,*/*;q=0.8", forHTTPHeaderField: "Accept")
        var watcher: NSKeyValueObservation?
        var stopped: Failure?
        let task = URLSession.shared.downloadTask(with: request) { location, response, error in
            watcher?.invalidate()
            watcher = nil
            if let stopped = stopped {
                completion(.failure(stopped))
                return
            }
            guard error == nil, let location = location,
                  (response as? HTTPURLResponse).map({ (200..<300).contains($0.statusCode) }) ?? true
            else {
                completion(.failure((error as NSError?)?.code == NSURLErrorCannotWriteToFile ? Failure.noSpace : Failure.download))
                return
            }
            // O arquivo baixado some quando esta função termina: fica na pasta do envio
            let kept = job.folder.appendingPathComponent(UUID().uuidString)
            do {
                try FileManager.default.moveItem(at: location, to: kept)
                completion(.success((kept, response)))
            } catch {
                completion(.failure(Failure.download))
            }
        }
        var checked = false
        var reported = -1.0
        watcher = task.observe(\.countOfBytesReceived) { task, _ in
            let expected = task.countOfBytesExpectedToReceive
            guard expected > 0 else { return }
            if !checked {
                checked = true
                if original, expected > maxFileBytes {
                    stopped = .tooBig
                    task.cancel()
                    return
                }
                // Não cabe no iPhone: avisa já, em vez de baixar por minutos e falhar no fim
                let free = (try? job.folder.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]))?
                    .volumeAvailableCapacityForImportantUsage ?? 0
                if free > 0, expected + 100 * 1024 * 1024 > free {
                    stopped = .noSpace
                    task.cancel()
                    return
                }
            }
            let fraction = min(1, Double(task.countOfBytesReceived) / Double(expected))
            if fraction - reported >= 0.02 {
                reported = fraction
                progress("download", fraction)
            }
        }
        job.add(task)
        task.resume()
    }

    /// Do arquivo baixado ao que vai para a área de transferência.
    private static func entry(from file: URL, response: URLResponse?, url: URL, original: Bool, progress: @escaping Progress,
                              completion: @escaping (Result<Entry, Error>) -> Void) {
        let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int) ?? 0
        guard size > 0, let data = try? Data(contentsOf: file, options: .alwaysMapped) else {
            completion(.failure(Failure.download))
            return
        }
        let declared = utType(mime: response?.mimeType, url: url)
        guard let type = detectType(data.prefix(16), declared: declared) else {
            completion(.failure(Failure.unsupported))
            return
        }
        if type.conforms(to: .image) {
            completion(imageItem(data: data, file: file, type: type, original: original).map { Entry.data($0.0, bytes: $0.1) })
            return
        }

        // Com a extensão do tipo: o iPhone reconhece o vídeo pelo nome do arquivo
        var named = file
        if let ext = type.preferredFilenameExtension {
            let renamed = file.appendingPathExtension(ext)
            if (try? FileManager.default.moveItem(at: file, to: renamed)) != nil { named = renamed }
        }
        if type.conforms(to: .movie), !original {
            prepareVideo(named, url: url, progress: progress, completion: completion)
            return
        }
        guard Int64(size) <= maxFileBytes else {
            completion(.failure(Failure.tooBig))
            return
        }
        completion(.success(.file(named, types: names(of: type), bytes: size)))
    }

    /// Vídeo baixado: vai como está se já serve; senão, ganha a versão otimizada.
    private static func prepareVideo(_ file: URL, url: URL, progress: @escaping Progress,
                                     completion: @escaping (Result<Entry, Error>) -> Void) {
        progress("optimize", 0)
        KeyconSmartVideo.prepare(file: file, remote: url, consume: true, lowMemory: true,
                                 progress: { progress("optimize", $0) }) { ready, _, error in
            if let ready = ready {
                completion(.success(videoEntry(ready)))
            } else {
                completion(.failure(error ?? Failure.unsupported))
            }
        }
    }

    /// Vídeo pronto (KeyconSmartVideo): o tipo vem da extensão.
    private static func videoEntry(_ file: URL) -> Entry {
        let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int) ?? 0
        let type = UTType(filenameExtension: file.pathExtension.lowercased()) ?? .mpeg4Movie
        return .file(file, types: [type.identifier], bytes: size)
    }

    /**
     * Foto: JPEG, PNG e GIF vão como estão (todo app de conversa cola). HEIC, WebP,
     * AVIF e outros vão em JPEG (no "como arquivo", o original vai junto: quem aceita,
     * cola o original).
     */
    private static func imageItem(data: Data, file: URL, type: UTType, original: Bool) -> Result<([String: Any], Int), Error> {
        if type == .jpeg || type == .png || type == .gif {
            return .success(([type.identifier: data], data.count))
        }
        guard let jpeg = jpegCopy(of: file) else {
            // O iPhone não abre esta foto: não cola em lugar nenhum, então nem copia
            // (nunca vai um arquivo que o app da conversa não aceita)
            return .failure(Failure.unsupported)
        }
        var item: [String: Any] = [UTType.jpeg.identifier: jpeg]
        var bytes = jpeg.count
        if original {
            item[type.identifier] = data
            bytes += data.count
        }
        return .success((item, bytes))
    }

    /// A foto em JPEG, reduzida pelo ImageIO (não abre a foto inteira na memória).
    private static func jpegCopy(of file: URL) -> Data? {
        guard let source = CGImageSourceCreateWithURL(file as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary) else {
            return nil
        }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: maxImagePixels,
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        let out = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(out as CFMutableData, UTType.jpeg.identifier as CFString, 1, nil) else {
            return nil
        }
        CGImageDestinationAddImage(destination, image, [kCGImageDestinationLossyCompressionQuality: 0.88] as CFDictionary)
        guard CGImageDestinationFinalize(destination) else { return nil }
        return out as Data
    }

    /// Os nomes do tipo que os apps procuram ao colar (o áudio m4a tem dois).
    private static func names(of type: UTType) -> [String] {
        if type == .mpeg4Audio { return [UTType.mpeg4Audio.identifier, "com.apple.m4a-audio"] }
        return [type.identifier]
    }

    // MARK: - Tipo do arquivo

    /**
     * O tipo pelo conteúdo (primeiros bytes); sem reconhecer, o que o servidor ou o nome
     * dizem. nil = um formato que nenhum app de conversa cola (WebM, Ogg/Opus, desconhecido).
     */
    private static func detectType(_ head: Data, declared: UTType) -> UTType? {
        let b = [UInt8](head)
        func has(_ text: String, at offset: Int) -> Bool {
            let bytes = Array(text.utf8)
            return b.count >= offset + bytes.count && Array(b[offset..<(offset + bytes.count)]) == bytes
        }
        if b.count >= 3, b[0] == 0xFF, b[1] == 0xD8, b[2] == 0xFF { return .jpeg }
        if b.count >= 4, b[0] == 0x89, has("PNG", at: 1) { return .png }
        if has("GIF8", at: 0) { return .gif }
        if has("RIFF", at: 0), has("WEBP", at: 8) { return .webP }
        if has("RIFF", at: 0), has("WAVE", at: 8) { return .wav }
        if has("%PDF", at: 0) { return .pdf }
        if has("BM", at: 0), b.count >= 10, b[6...9].allSatisfy({ $0 == 0 }) { return .bmp }
        if b.count >= 4, (b[0] == 0x49 && b[1] == 0x49 && b[2] == 0x2A && b[3] == 0x00) || (b[0] == 0x4D && b[1] == 0x4D && b[2] == 0x00 && b[3] == 0x2A) {
            return .tiff
        }
        if has("ID3", at: 0) { return .mp3 }
        // Gravado no navegador (WebM) ou Ogg/Opus: o iPhone não cola nem converte
        if has("OggS", at: 0) { return nil }
        if b.count >= 4, b[0] == 0x1A, b[1] == 0x45, b[2] == 0xDF, b[3] == 0xA3 { return nil }
        if b.count >= 2, b[0] == 0xFF {
            if b[1] & 0xF6 == 0xF0 { return UTType("public.aac-audio") ?? .audio }
            if b[1] & 0xE0 == 0xE0 { return .mp3 }
        }
        // MP4, MOV, M4A, HEIC, AVIF: "ftyp" e a marca do formato
        if has("ftyp", at: 4), b.count >= 12 {
            let brand = String(bytes: b[8..<12], encoding: .ascii) ?? ""
            switch brand {
            case "heic", "heix", "heim", "heis", "hevc", "hevx": return .heic
            case "mif1", "msf1": return .heif
            case "avif", "avis": return UTType("public.avif") ?? .image
            case "M4A ", "M4B ": return .mpeg4Audio
            case "qt  ": return .quickTimeMovie
            case "M4V ", "M4VH", "M4VP": return UTType("com.apple.m4v-video") ?? .mpeg4Movie
            default:
                // Marca genérica (isom, mp42...): vale o que o servidor disse; sem dizer, vídeo
                if declared.conforms(to: .audio) { return .mpeg4Audio }
                if declared.conforms(to: .movie) { return declared }
                return .mpeg4Movie
            }
        }
        // MOV antigo (de câmera), sem "ftyp": começa direto pelos blocos do vídeo
        if ["moov", "mdat", "wide", "free", "skip"].contains(where: { has($0, at: 4) }) {
            return declared.conforms(to: .movie) ? declared : .quickTimeMovie
        }
        // Não reconheceu pelo conteúdo: só documento que o iPhone conhece (Word, Excel,
        // texto...). Áudio, vídeo ou foto que não reconheceu (AMR, FLAC, MKV, AVI, SVG...):
        // nenhum app de conversa cola, então nem copia
        if declared.isDynamic || declared == .data { return nil }
        if declared.conforms(to: .audiovisualContent) || declared.conforms(to: .image) { return nil }
        return declared
    }

    private static func utType(mime: String?, url: URL) -> UTType {
        if let mime = mime?.lowercased(), mime != "application/octet-stream", mime != "binary/octet-stream",
           let type = UTType(mimeType: mime), !type.isDynamic {
            return type
        }
        if let type = UTType(filenameExtension: url.pathExtension.lowercased()), !type.isDynamic { return type }
        return .data
    }
}
