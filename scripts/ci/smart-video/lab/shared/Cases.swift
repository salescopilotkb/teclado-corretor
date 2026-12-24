import Foundation

/// Um passo do teste. O app grava o pedido no App Group; o teclado faz e grava o resultado.
struct LabCase {
    var id: String
    /// text = copiar um texto (o iPhone, sem o nosso código) · copy = copiar · cancel = copiar e tocar em Cancelar · die = o teclado fecha · leave = sair do app no meio
    /// hide = fechar o teclado no meio, sem sair do app
    var action = "copy"
    var files: [String] = []
    /// Limite dos ajustes (2000 = nada é convertido)
    var limitMB = 2000
    var mode = "auto"
    var paste = true
    /// Quantos segundos fica fora do app (leave) ou com o teclado fechado (hide)
    var away: UInt32 = 20
    var timeout: TimeInterval = 60
    /// Faz de conta que o iPhone não deixa o teclado converter
    var refuse = false
}

enum Lab {
    static let group = "group.com.keycon.app"
    static let server = "http://127.0.0.1:8099/"

    static func file(_ name: String) -> URL {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)!.appendingPathComponent(name)
    }

    static func write(_ name: String, _ value: [String: Any]) {
        try? JSONSerialization.data(withJSONObject: value).write(to: file(name), options: .atomic)
    }

    static func read(_ name: String) -> [String: Any]? {
        guard let data = try? Data(contentsOf: file(name)) else { return nil }
        return try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    }

    static let cases: [LabCase] = {
        // A primeira cópia de um simulador recém-ligado demora: um texto mostra quanto é dele
        var list = [LabCase(id: "texto", action: "text", paste: false, timeout: 90), LabCase(id: "auto-5", files: ["5.mp4"])]
        // Vários de uma vez, foto e áudio
        list.append(LabCase(id: "tres-juntos", files: ["5.mp4", "10.mp4", "foto.jpg"]))
        list.append(LabCase(id: "audio", files: ["som.m4a"]))
        // Mais arquivos que as conexões do iPhone (4), com os primeiros demorando mais de um minuto
        list.append(LabCase(id: "fila", files: ["arrasta/5.mp4", "arrasta/10.mp4", "arrasta/15.mp4", "arrasta/20.mp4", "foto.jpg", "som.m4a", "30.mp4"], timeout: 200))
        // Internet ruim (servidor.py): a conexão cai na metade; o servidor não responde
        list.append(LabCase(id: "conexao-cai", files: ["cai/20.mp4"], timeout: 120))
        list.append(LabCase(id: "sem-resposta", files: ["mudo/5.mp4"], paste: false, timeout: 120))
        // Sai do app durante o download: um termina com a pessoa fora; o outro, só na volta
        list.append(LabCase(id: "sai-e-termina", action: "leave", files: ["lento/10.mp4"], timeout: 120))
        list.append(LabCase(id: "sai-baixando", action: "leave", files: ["arrasta/15.mp4"], away: 50, timeout: 100))
        // Se o iPhone fechou o teclado nesse tempo: tocar de novo continua de onde parou
        list.append(LabCase(id: "sai-baixando-denovo", files: ["arrasta/15.mp4"], timeout: 120))
        // Rolou a conversa: o teclado fecha, e o download continua ou espera a volta
        list.append(LabCase(id: "teclado-fechado", action: "hide", files: ["arrasta/10.mp4"], away: 40, timeout: 120))
        // Cancelar com o arquivo ainda baixando: o que já veio tem de sair do disco
        list.append(LabCase(id: "cancela-baixando", action: "cancel", files: ["arrasta/30.mp4"], paste: false))
        // O iPhone não deixa o teclado converter: depois de insistir, fica para o app, e na próxima nem tenta
        list.append(LabCase(id: "recusa", files: ["outro/02-33mb.mp4"], limitMB: 24, paste: false, timeout: 90, refuse: true))
        list.append(LabCase(id: "recusa-denovo", files: ["outro/02-33mb.mp4"], limitMB: 24, paste: false, timeout: 30))
        // Convertendo de verdade
        list.append(LabCase(id: "converte-33", files: ["02-33mb.mp4"], limitMB: 24, timeout: 240))
        list.append(LabCase(id: "converte-33-denovo", files: ["02-33mb.mp4"], limitMB: 24))
        list.append(LabCase(id: "cancela", action: "cancel", files: ["06-longo.mp4"], limitMB: 24, paste: false))
        // Sai do app no meio e volta: o envio continua sozinho. Depois, o mesmo vídeo já está pronto
        list.append(LabCase(id: "sai-no-meio", action: "leave", files: ["06-longo.mp4"], limitMB: 24, timeout: 420))
        list.append(LabCase(id: "volta", files: ["06-longo.mp4"], limitMB: 24))
        // O teclado fecha entre o copiar e o colar
        for mode in ["data", "file"] {
            list.append(LabCase(id: "fecha-\(mode)", files: ["20.mp4"], mode: mode, paste: false))
            list.append(LabCase(id: "fecha-\(mode)-colar", action: "die"))
        }
        // Até onde o iPhone copia: como o app faz (auto) e tudo na memória (data)
        list += [10, 15, 20, 30, 50, 64, 100, 250, 500, 1000].map { LabCase(id: "auto-\($0)", files: ["\($0).mp4"]) }
        list += [30, 50, 100, 250, 500, 1000].map { LabCase(id: "data-\($0)", files: ["\($0).mp4"], mode: "data") }
        return list
    }()
}
