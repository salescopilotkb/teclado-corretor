import Foundation

/// Um passo do teste. A ordem importa: primeiro o que a pessoa faz, depois cada forma de converter
/// sozinha, e no fim o que fecha o teclado.
struct Caso {
    enum Tipo: String {
        /// Como a pessoa faz: baixa, reduz, copia e cola
        case envio
        /// Só a conversão, de uma forma só
        case forma
        /// Ocupa memória até o iPhone fechar o teclado: mostra o limite dele
        case memoria
    }

    let id: String
    let tipo: Tipo
    var video = "hd"
    /// "iphone" (o serviço do iPhone), "720" e "480" (o teclado, com pouca memória) ou "1.0.169" (como era)
    var forma = ""
    /// Quantos MB deixar livres antes de começar (0 = não mexe). Faz o papel do React Native, que ocupa
    /// boa parte da memória do teclado do KEYCON
    var livre = 0
    /// O arquivo como está, sem reduzir
    var original = false
    /// Sai do app no meio e volta
    var sai = false

    static let todos: [Caso] = {
        var lista: [Caso] = []
        for (video, livre) in [("hd", 25), ("hdr", 25), ("4k", 25), ("hd", 10), ("longo", 20)] {
            lista.append(Caso(id: "envio-\(video)-\(livre)", tipo: .envio, video: video, livre: livre))
        }
        // O original, sem reduzir: o iPhone entrega um arquivo grande que veio de um teclado?
        lista.append(Caso(id: "original-longo", tipo: .envio, video: "longo", livre: 20, original: true))
        lista.append(Caso(id: "original-hdr", tipo: .envio, video: "hdr", livre: 20, original: true))
        for video in ["hd", "hdr", "4k"] {
            for (forma, livre) in [("iphone", 10), ("480", 15), ("720", 30), ("1.0.169", 30)] {
                lista.append(Caso(id: "forma-\(forma)-\(video)-\(livre)", tipo: .forma, video: video, forma: forma, livre: livre))
            }
        }
        lista.append(Caso(id: "forma-iphone-hd-4", tipo: .forma, video: "hd", forma: "iphone", livre: 4))
        lista.append(Caso(id: "sai-no-meio", tipo: .envio, video: "longo", livre: 20, sai: true))
        lista.append(Caso(id: "memoria", tipo: .memoria))
        return lista
    }()
}
