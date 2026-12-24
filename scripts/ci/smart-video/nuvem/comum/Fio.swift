import Foundation

/// A conversa entre o teclado e o app, dentro do iPhone. Na nuvem não há App Group: vai por HTTP, num
/// soquete simples, que quase não usa memória e entrega o aviso mesmo se o iPhone fechar o teclado logo depois.
enum Fio {
    static let porta: UInt16 = 8099
    static let base = "http://127.0.0.1:8099/"

    static func comEndereco<T>(_ usa: (UnsafePointer<sockaddr>, socklen_t) -> T) -> T {
        var endereco = sockaddr_in()
        endereco.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        endereco.sin_family = sa_family_t(AF_INET)
        endereco.sin_port = porta.bigEndian
        endereco.sin_addr.s_addr = inet_addr("127.0.0.1")
        return withUnsafePointer(to: &endereco) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { usa($0, socklen_t(MemoryLayout<sockaddr_in>.size)) }
        }
    }

    static func prepara(_ soquete: Int32) {
        var sim: Int32 = 1
        setsockopt(soquete, SOL_SOCKET, SO_NOSIGPIPE, &sim, socklen_t(MemoryLayout<Int32>.size))
        var espera = timeval(tv_sec: 10, tv_usec: 0)
        setsockopt(soquete, SOL_SOCKET, SO_RCVTIMEO, &espera, socklen_t(MemoryLayout<timeval>.size))
        setsockopt(soquete, SOL_SOCKET, SO_SNDTIMEO, &espera, socklen_t(MemoryLayout<timeval>.size))
    }

    static func envia(_ soquete: Int32, _ dados: Data) -> Bool {
        dados.withUnsafeBytes { bytes in
            var enviado = 0
            while enviado < bytes.count {
                let n = send(soquete, bytes.baseAddress! + enviado, bytes.count - enviado, 0)
                if n <= 0 { return false }
                enviado += n
            }
            return true
        }
    }

    /// Lê até `pronto` dizer que chega, ou até o outro lado fechar.
    static func recebe(_ soquete: Int32, ate pronto: (Data) -> Bool) -> Data {
        var tudo = Data()
        var pedaco = [UInt8](repeating: 0, count: 16 * 1024)
        while !pronto(tudo) {
            let n = recv(soquete, &pedaco, pedaco.count, 0)
            if n <= 0 { break }
            tudo.append(contentsOf: pedaco[0..<n])
        }
        return tudo
    }

    static let fimDaCabeca = Data("\r\n\r\n".utf8)

    /// Manda e devolve a resposta (nil = o app não ouviu; `errno` diz por quê).
    static func manda(_ caminho: String, _ valor: [String: Any]) -> [String: Any]? {
        guard let corpo = try? JSONSerialization.data(withJSONObject: valor) else { return nil }
        let soquete = socket(AF_INET, SOCK_STREAM, 0)
        guard soquete >= 0 else { return nil }
        defer { close(soquete) }
        prepara(soquete)
        guard comEndereco({ connect(soquete, $0, $1) }) == 0 else { return nil }
        let cabeca = "POST /\(caminho) HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: \(corpo.count)\r\n\r\n"
        guard envia(soquete, Data(cabeca.utf8) + corpo) else { return nil }
        let resposta = recebe(soquete) { _ in false }
        guard let fim = resposta.range(of: fimDaCabeca) else { return nil }
        return (try? JSONSerialization.jsonObject(with: resposta[fim.upperBound...])) as? [String: Any] ?? [:]
    }
}
