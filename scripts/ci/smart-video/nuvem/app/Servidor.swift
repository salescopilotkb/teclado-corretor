import Foundation

/// O papel da nuvem e do App Group: entrega os vídeos ao teclado e recebe o que ele conta.
final class Servidor {
    /// O que o teclado contou: caminho e valor. Devolve a resposta para ele. Fora da fila principal.
    var ouve: ((String, [String: Any]) -> [String: Any])?
    private let pasta: URL
    private let fila = DispatchQueue(label: "servidor", attributes: .concurrent)
    private var escuta: Int32 = -1

    init(pasta: URL) { self.pasta = pasta }

    func liga() {
        Thread.detachNewThread { [self] in
            while true {
                let soquete = socket(AF_INET, SOCK_STREAM, 0)
                var sim: Int32 = 1
                setsockopt(soquete, SOL_SOCKET, SO_REUSEADDR, &sim, socklen_t(MemoryLayout<Int32>.size))
                if Fio.comEndereco({ bind(soquete, $0, $1) }) == 0, listen(soquete, 16) == 0 {
                    escuta = soquete
                    while true {
                        let cliente = accept(soquete, nil, nil)
                        if cliente < 0 { break }
                        fila.async { self.atende(cliente) }
                    }
                }
                close(soquete)
                usleep(300_000)
            }
        }
    }

    /// Depois de uma pausa do iPhone (outro app na frente), o soquete que escutava não ouve mais ninguém.
    func religa() { shutdown(escuta, SHUT_RDWR); close(escuta) }

    private func atende(_ cliente: Int32) {
        defer { close(cliente) }
        Fio.prepara(cliente)
        var pedido = Fio.recebe(cliente) { $0.range(of: Fio.fimDaCabeca) != nil }
        guard let fim = pedido.range(of: Fio.fimDaCabeca) else { return }
        let linhas = String(decoding: pedido[..<fim.lowerBound], as: UTF8.self).components(separatedBy: "\r\n")
        let primeira = linhas[0].components(separatedBy: " ")
        guard primeira.count > 1 else { return }
        func campo(_ nome: String) -> String? {
            linhas.first { $0.lowercased().hasPrefix(nome + ":") }.map { $0.dropFirst(nome.count + 1).trimmingCharacters(in: .whitespaces) }
        }
        let caminho = String(primeira[1].dropFirst())
        if primeira[0] == "POST" {
            let tamanho = Int(campo("content-length") ?? "") ?? 0
            var corpo = Data(pedido[fim.upperBound...])
            pedido = Data()
            while corpo.count < tamanho {
                let mais = Fio.recebe(cliente) { !$0.isEmpty }
                if mais.isEmpty { return }
                corpo.append(mais)
            }
            let valor = (try? JSONSerialization.jsonObject(with: corpo)) as? [String: Any] ?? [:]
            let resposta = (try? JSONSerialization.data(withJSONObject: ouve?(caminho, valor) ?? [:])) ?? Data("{}".utf8)
            responde(cliente, "200 OK", ["Content-Type: application/json"], resposta.count)
            _ = Fio.envia(cliente, resposta)
            return
        }
        entrega(cliente, caminho, campo("range"), soCabeca: primeira[0] == "HEAD")
    }

    private func responde(_ cliente: Int32, _ estado: String, _ campos: [String], _ tamanho: Int) {
        let cabeca = (["HTTP/1.1 \(estado)", "Content-Length: \(tamanho)", "Connection: close"] + campos).joined(separator: "\r\n") + "\r\n\r\n"
        _ = Fio.envia(cliente, Data(cabeca.utf8))
    }

    /// Um vídeo, inteiro ou a partir de um ponto. O nome é o fim do caminho; o começo só faz o teclado
    /// achar que é outro vídeo.
    private func entrega(_ cliente: Int32, _ caminho: String, _ trecho: String?, soCabeca: Bool) {
        let arquivo = pasta.appendingPathComponent((caminho as NSString).lastPathComponent)
        guard let leitor = try? FileHandle(forReadingFrom: arquivo), let total = try? leitor.seekToEnd() else {
            responde(cliente, "404 Not Found", [], 0)
            return
        }
        defer { try? leitor.close() }
        var inicio: UInt64 = 0, fim = total - 1
        let partes = trecho?.replacingOccurrences(of: "bytes=", with: "").components(separatedBy: "-")
        if let partes = partes, partes.count == 2 {
            inicio = UInt64(partes[0]) ?? 0
            fim = min(UInt64(partes[1]) ?? fim, fim)
        }
        guard inicio <= fim, (try? leitor.seek(toOffset: inicio)) != nil else {
            responde(cliente, "416 Range Not Satisfiable", [], 0)
            return
        }
        var campos = ["Content-Type: \(arquivo.pathExtension == "mov" ? "video/quicktime" : "video/mp4")", "Accept-Ranges: bytes", "ETag: \"\(total)\""]
        if trecho != nil { campos.append("Content-Range: bytes \(inicio)-\(fim)/\(total)") }
        responde(cliente, trecho == nil ? "200 OK" : "206 Partial Content", campos, Int(fim - inicio + 1))
        var falta = soCabeca ? 0 : Int(fim - inicio + 1)
        while falta > 0 {
            let foi: Bool = autoreleasepool {
                guard let dados = try? leitor.read(upToCount: min(falta, 1 << 19)), !dados.isEmpty else { return false }
                falta -= dados.count
                return Fio.envia(cliente, dados)
            }
            if !foi { return }
        }
    }
}
