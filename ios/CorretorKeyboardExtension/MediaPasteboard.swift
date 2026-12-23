import UIKit
import ImageIO
import UniformTypeIdentifiers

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
 * nomes dele). Formato que nenhum app cola não é copiado: o teclado avisa e manda
 * o link, em vez de deixar a pessoa procurando um "Colar" que nunca aparece.
 *
 * Memória: a extensão tem pouca (~50–70 MB) e passar disso fecha o teclado no meio
 * da cópia (o "Colar" não aparecia). Agora o arquivo é lido sem carregar na memória
 * (mapeado do disco) e a foto que precisa virar JPEG é reduzida pelo ImageIO, sem
 * abrir a foto inteira (uma foto de 12 MP aberta ocupava ~48 MB).
 *
 * Precisa do Acesso Total (internet + área de transferência). Arquivos muito
 * grandes não são copiados (vão pelo app KEYCON).
 */
enum MediaPasteboard {

    /// Maior arquivo que o teclado copia (o resto vai pelo app).
    static let maxFileBytes = 25 * 1024 * 1024
    static let maxTotalBytes = 40 * 1024 * 1024
    /// Foto convertida para JPEG: lado maior (os apps de conversa reduzem para menos que isso).
    static let maxImagePixels = 2560

    enum Failure: LocalizedError {
        case noFullAccess
        case badUrl
        case download
        case tooBig
        case unsupported
        case pasteboard

        var errorDescription: String? {
            switch self {
            case .noFullAccess:
                return "Ligue o Acesso Total do KEYCON (Ajustes › Geral › Teclado › Teclados › KEYCON) para enviar arquivos pelo teclado."
            case .badUrl: return "Link do arquivo inválido."
            case .download: return "Não foi possível baixar o arquivo. Confira a internet."
            // O teclado procura "grande demais" para abrir o app (CorretorKeyboard.tsx)
            case .tooBig: return "Arquivo grande demais para enviar pelo teclado. Envie pelo app KEYCON."
            case .unsupported: return "Este formato de arquivo não pode ser colado na conversa."
            case .pasteboard: return "Não foi possível copiar o arquivo. Tente de novo."
            }
        }
    }

    /// Onde ficam os arquivos baixados da última cópia (apagados na cópia seguinte).
    private static var folder: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("keycon-paste", isDirectory: true)
    }

    /// Baixa os arquivos e põe todos na área de transferência (um item por arquivo).
    static func copy(_ urls: [String], original: Bool = false, completion: @escaping (Result<Void, Error>) -> Void) {
        let parsed = urls.compactMap { URL(string: $0) }
        guard !parsed.isEmpty, parsed.count == urls.count else {
            completion(.failure(Failure.badUrl))
            return
        }
        // A cópia anterior já está com o iPhone: os arquivos dela podem sair
        try? FileManager.default.removeItem(at: folder)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)

        var items = [[String: Any]](repeating: [:], count: parsed.count)
        var failure: Error?
        var total = 0
        let lock = NSLock()
        let group = DispatchGroup()

        for (index, url) in parsed.enumerated() {
            group.enter()
            var request = URLRequest(url: url)
            // Sites e CDNs escolhem o formato pelo Accept: sem ele, mandam WebP/AVIF, que não colam
            request.setValue("image/jpeg,image/png,image/gif;q=0.9,video/*;q=0.9,audio/*;q=0.9,*/*;q=0.8", forHTTPHeaderField: "Accept")
            URLSession.shared.downloadTask(with: request) { location, response, error in
                defer { group.leave() }
                let result = item(from: location, response: response, error: error, url: url, original: original)
                lock.lock()
                defer { lock.unlock() }
                switch result {
                case .success(let (item, bytes)):
                    total += bytes
                    if total > maxTotalBytes { failure = failure ?? Failure.tooBig }
                    items[index] = item
                case .failure(let e):
                    failure = failure ?? e
                }
            }.resume()
        }

        group.notify(queue: .main) {
            if let failure = failure {
                completion(.failure(failure))
                return
            }
            let board = UIPasteboard.general
            let before = board.changeCount
            // Só neste iPhone: sem mandar dezenas de MB para o Mac e o iPad (Área de Transferência
            // Universal), o que atrasava o "Colar"
            board.setItems(items, options: [.localOnly: true])
            // O iPhone guardou mesmo? (sem isso, a pessoa procuraria um "Colar" que não vem)
            guard board.changeCount != before, board.numberOfItems == items.count else {
                completion(.failure(Failure.pasteboard))
                return
            }
            completion(.success(()))
        }
    }

    // MARK: - Um arquivo

    /// Um item da área de transferência: { tipo do arquivo: conteúdo } (um ou mais tipos).
    private static func item(from location: URL?, response: URLResponse?, error: Error?, url: URL, original: Bool)
        -> Result<([String: Any], Int), Error>
    {
        guard error == nil, let location = location,
              (response as? HTTPURLResponse).map({ (200..<300).contains($0.statusCode) }) ?? true
        else { return .failure(Failure.download) }

        let size = (try? FileManager.default.attributesOfItem(atPath: location.path)[.size] as? Int) ?? 0
        if size > maxFileBytes { return .failure(Failure.tooBig) }
        guard size > 0 else { return .failure(Failure.download) }

        // O arquivo baixado some quando esta função termina: fica na pasta do teclado e é
        // lido direto do disco (mapeado), sem ocupar a memória da extensão
        let kept = folder.appendingPathComponent(UUID().uuidString)
        do {
            try FileManager.default.moveItem(at: location, to: kept)
        } catch {
            return .failure(Failure.download)
        }
        guard let data = try? Data(contentsOf: kept, options: .alwaysMapped), !data.isEmpty else {
            return .failure(Failure.download)
        }

        let declared = utType(mime: response?.mimeType, url: url)
        guard let type = detectType(data.prefix(16), declared: declared) else { return .failure(Failure.unsupported) }

        if type.conforms(to: .image) { return imageItem(data: data, file: kept, type: type, original: original) }

        var item: [String: Any] = [:]
        for name in names(of: type) { item[name] = data }
        return .success((item, data.count))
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
