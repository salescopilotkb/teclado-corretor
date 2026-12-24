import UIKit

/// Um passo do teste. O app grava o pedido no App Group; o teclado faz e grava o resultado.
struct LabCase {
    var id: String
    /// text = copiar um texto (o iPhone, sem o nosso código) · copy = copiar · cancel = copiar e tocar em Cancelar · die = o teclado fecha · leave = sair do app no meio
    /// kill = o iPhone mata o teclado no meio da conversão, como quando a memória acaba
    /// app = quem copia é o app do laboratório · raw = é o teclado, mas sem o código do KEYCON
    /// context = quanto de um texto comprido o iPhone mostra ao teclado
    /// hide = fechar o teclado no meio, sem sair do app
    /// full = copiar com o iPhone cheio (o run.sh põe um disco de 40 MB no lugar da pasta temporária)
    var action = "copy"
    var files: [String] = []
    /// Limite dos ajustes (2000 = nada é convertido)
    var limitMB = 2000
    var mode = "auto"
    var paste = true
    /// Quantos segundos fica fora do app (leave) ou com o teclado fechado (hide)
    var away: UInt32 = 20
    var timeout: TimeInterval = 60
    /// O que o laboratório finge (Falhas.m): o teclado não pode converter, o iPhone também não, e quantos
    /// MB sobram para o teclado (0 = o simulador, sem limite)
    var noKeyboard = false
    var noPhone = false
    var freeMB = 0
    /// O iPhone demora a dizer que guardou a cópia
    var late = false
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

    /// Só o que a Apple oferece, sem o código do KEYCON. O arquivo já está no App Group (run.sh)
    static func rawCopy(_ name: String, _ mode: String) -> String {
        let types = ["jpg": "public.jpeg", "m4a": "com.apple.m4a-audio", "mp4": "public.mpeg-4"]
        let url = file(name), type = types[url.pathExtension] ?? "public.data", board = UIPasteboard.general
        if mode == "data" {
            board.setItems([[type: (try? Data(contentsOf: url)) ?? Data()]], options: [.localOnly: true])
        } else {
            let provider = NSItemProvider()
            provider.registerFileRepresentation(forTypeIdentifier: type, fileOptions: [], visibility: .all) { done in
                done(url, false, nil)
                return nil
            }
            board.setItemProviders([provider], localOnly: true, expirationDate: nil)
        }
        return board.numberOfItems == 1 ? "ok" : "não copiou"
    }

    /// LAB_CASES=controle: quando o "Colar" falha, de quem é a culpa? Do nosso código, de copiar de
    /// dentro de um teclado, ou do próprio simulador?
    /// LAB_CASES=falhas: o que só acontece num iPhone de verdade (pouca memória, conversão recusada).
    static let cases: [LabCase] = {
        switch ProcessInfo.processInfo.environment["LAB_CASES"] {
        case "controle": return control
        case "falhas": return failures
        default: return all
        }
    }()

    /// Em todos, o vídeo tem de ser colado: menor, ou o original quando nada dá certo
    private static let failures: [LabCase] = {
        func video(_ id: String, _ files: [String], noPhone: Bool = false, noKeyboard: Bool = false, freeMB: Int = 0) -> LabCase {
            var one = LabCase(id: id, files: files.map { "\($0)/02-33mb.mp4" }, limitMB: 24, timeout: 240)
            one.noPhone = noPhone
            one.noKeyboard = noKeyboard
            one.freeMB = freeMB
            return one
        }
        // Recém-ligado, o simulador às vezes para uns minutos depois da primeira cópia: o segundo texto espera
        var list = [LabCase(id: "texto", action: "text", paste: false, timeout: 90), LabCase(id: "texto-2", action: "text", paste: false, timeout: 400)]
        // A confirmação da cópia chega depois, com o vídeo na memória e por arquivo
        for mode in ["data", "file"] {
            var one = LabCase(id: "confirma-depois-\(mode)", files: ["5.mp4"], mode: mode)
            one.late = true
            list.append(one)
        }
        // Quase sem memória: quem converte é o iPhone
        list += [video("quase-sem-memoria", ["c"], noKeyboard: true, freeMB: 4), video("quase-sem-memoria-denovo", ["c"])]
        // Nada converte: vão os originais; na próxima vez, na hora, sem baixar nem tentar de novo
        list += [video("recusa", ["a", "b"], noPhone: true, noKeyboard: true), video("recusa-a", ["a"]), video("recusa-b", ["b"])]
        // O iPhone não converte: em 4 MB o teclado nem tenta, em 15 sai em 480p, em 40 em 720p
        list += [4, 15, 40].map { video("sozinho-\($0)", ["s\($0)"], noPhone: true, freeMB: $0) }
        // O iPhone mata o teclado no meio, três vezes: cada volta começa na forma seguinte
        for round in 1...3 { list.append(LabCase(id: "mata-\(round)", action: "kill", files: ["06-longo.mp4"], limitMB: 24, paste: false, timeout: 150)) }
        list.append(LabCase(id: "mata-e-cola", files: ["06-longo.mp4"], limitMB: 24, timeout: 420))
        // Com pouca memória: sair do app no meio e voltar, e cancelar
        list.append(LabCase(id: "sai-no-meio", action: "leave", files: ["y/06-longo.mp4"], limitMB: 24, timeout: 420, freeMB: 15))
        list.append(LabCase(id: "cancela", action: "cancel", files: ["x/06-longo.mp4"], limitMB: 24, paste: false, freeMB: 4))
        return list
    }()

    private static let control: [LabCase] = {
        var list = [LabCase(id: "texto", action: "text", timeout: 90), LabCase(id: "ficha", action: "context", paste: false)]
        for action in ["app", "raw"] {
            for (kind, file, mode) in [("foto", "foto.jpg", "data"), ("audio", "som.m4a", "data"), ("video", "5.mp4", "data"), ("video-arquivo", "5.mp4", "file")] {
                list.append(LabCase(id: "\(action)-\(kind)", action: action, files: [file], mode: mode))
            }
        }
        for mode in ["data", "file"] { list.append(LabCase(id: "keycon-video-\(mode)", files: ["5.mp4"], mode: mode)) }
        return list
    }()

    private static let all: [LabCase] = {
        // A primeira cópia de um simulador recém-ligado demora: um texto mostra quanto é dele
        var list = [LabCase(id: "texto", action: "text", paste: false, timeout: 90), LabCase(id: "ficha", action: "context", paste: false)]
        list.append(LabCase(id: "auto-5", files: ["5.mp4"]))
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
        // O mesmo, com a conexão caída e o teclado esperando para continuar
        list.append(LabCase(id: "cancela-esperando", action: "cancel", files: ["caindo/30.mp4"], paste: false))
        // O espaço acaba no meio: o aviso tem de falar do espaço, e não da internet
        list.append(LabCase(id: "cheio", action: "full", files: ["semfim/20.mp4"], paste: false, timeout: 90))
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
