import UIKit
import os

/// O teclado do teste, num iPhone de verdade: faz o que o app pede, com o código do KEYCON, e conta
/// quanta memória cada coisa usa.
final class Teclado: UIInputViewController {
    private let rotulo = UILabel()
    private static weak var naTela: Teclado?
    private static var acesso = false
    private static let peso = Peso()

    override func viewDidLoad() {
        super.viewDidLoad()
        Self.naTela = self
        view.backgroundColor = .systemTeal
        rotulo.numberOfLines = 0
        rotulo.font = .systemFont(ofSize: 16)
        rotulo.textAlignment = .center
        rotulo.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(rotulo)
        let altura = view.heightAnchor.constraint(equalToConstant: 220)
        altura.priority = UILayoutPriority(999)
        NSLayoutConstraint.activate([
            altura,
            rotulo.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
            rotulo.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12),
            rotulo.centerYAnchor.constraint(equalTo: view.centerYAnchor),
        ])
        Self.acesso = hasFullAccess
        rotulo.text = "VIDEO KEYS\nacesso total: \(hasFullAccess)"
        _ = MediaPasteboard.takeStopped()
        _ = KeyconSmartVideo.takeUnfinished()
        _ = Self.batidas
    }

    // Como no teclado do KEYCON (KeyboardViewController)
    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        MediaPasteboard.isOnScreen = true
        // Sem o Acesso Total não há rede para contar: escreve no campo
        if !hasFullAccess { textDocumentProxy.insertText("SEM ACESSO TOTAL ") }
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        if Self.naTela === self { MediaPasteboard.isOnScreen = false }
    }

    /// Avisa o app que está vivo, de uma linha de trabalho só para isso; a resposta traz o próximo pedido.
    private static let batidas: Void = {
        Thread.detachNewThread {
            while true {
                autoreleasepool {
                    if let pedido = Fio.manda("vivo", ["pid": Int(getpid()), "acesso": acesso, "memoria": Memoria.texto]), let id = pedido["id"] as? String {
                        DispatchQueue.main.async { faz(id, pedido) }
                    }
                }
                usleep(350_000)
            }
        }
    }()

    private static func conta(_ texto: String, anota: Bool = false) {
        _ = Fio.manda("passo", ["texto": texto, "anota": anota])
    }

    private static func faz(_ id: String, _ pedido: [String: Any]) {
        naTela?.rotulo.text = id
        let livre = pedido["livre"] as? Int ?? 0
        let endereco = Fio.base + (pedido["video"] as? String ?? "")
        switch pedido["tipo"] as? String {
        case "envio":
            peso.enche(ate: livre)
            envia(id, endereco, original: pedido["original"] as? Bool ?? false)
        case "forma":
            converte(id, endereco, pedido["forma"] as? String ?? "", livre)
        default:
            sobe(id)
        }
    }

    private static func termina(_ id: String, _ texto: String) {
        DispatchQueue.global().async {
            _ = Fio.manda("fim", ["id": id, "texto": texto])
            peso.solta()
        }
    }

    /// O envio inteiro, pelo mesmo caminho do teclado do KEYCON
    private static func envia(_ id: String, _ endereco: String, original: Bool) {
        let medidor = Medidor(), inicio = Date()
        var fases: [String] = []
        MediaPasteboard.copy([endereco], original: original, progress: { fase, valor in
            DispatchQueue.main.async {
                if fases.last != fase { fases.append(fase) }
                naTela?.rotulo.text = "\(id)\n\(fase) \(Int(valor * 100))%"
            }
        }) { resultado in
            var texto = "COPIOU"
            if case .failure(let erro) = resultado { texto = "FALHOU \(erro.reason.localizedDescription)" }
            if case .success(true) = resultado { texto = "COPIOU (acima do limite)" }
            texto += String(format: "|%.1f s", Date().timeIntervalSince(inicio)) + "|\(fases.joined(separator: "+"))|\(medidor.para())"
            naTela?.rotulo.text = "\(id)\n\(texto)"
            termina(id, texto + "|" + passos(desde: inicio))
        }
    }

    /// O que o relatório do KEYCON anotou neste envio
    private static func passos(desde inicio: Date) -> String {
        let arquivo = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("smart-video-report.json")
        guard let dados = try? Data(contentsOf: arquivo), let todos = try? JSONSerialization.jsonObject(with: dados) as? [[String: Any]] else { return "sem relatório" }
        return todos.filter { ($0["at"] as? Double ?? 0) >= inicio.timeIntervalSince1970 * 1000 }.map { passo in
            var texto = passo.filter { !["at", "source", "result", "failures"].contains($0.key) }.map { "\($0.key)=\($0.value)" }.sorted().joined(separator: " ")
            for falha in passo["failures"] as? [[String: Any]] ?? [] {
                texto += " [" + falha.map { "\($0.key)=\($0.value)" }.sorted().joined(separator: " ") + "]"
            }
            if let feito = passo["result"] as? [String: Any] { texto += " → \(feito["width"] ?? "?")x\(feito["height"] ?? "?") \(((feito["size"] as? Int) ?? 0) / 1_048_576) MB" }
            return texto
        }.joined(separator: " // ")
    }

    private static func converte(_ id: String, _ endereco: String, _ forma: String, _ livre: Int) {
        let baixado = FileManager.default.temporaryDirectory.appendingPathComponent("origem." + (endereco as NSString).pathExtension)
        URLSession.shared.downloadTask(with: URL(string: endereco)!) { arquivo, _, erro in
            try? FileManager.default.removeItem(at: baixado)
            guard let arquivo = arquivo, (try? FileManager.default.moveItem(at: arquivo, to: baixado)) != nil else {
                termina(id, "NÃO BAIXOU \(erro.map { "\($0)" } ?? "")")
                return
            }
            peso.enche(ate: livre)
            let medidor = Medidor(), inicio = Date()
            conta("começou \(forma)")
            Formas.converte(baixado, forma: forma, limite: KeyconSmartVideo.pasteLimitBytes(), quadro: { fracao in
                medidor.olha(fracao)
            }, fim: { resumo in
                termina(id, resumo + String(format: "|%.1f s|", Date().timeIntervalSince(inicio)) + medidor.para())
                try? FileManager.default.removeItem(at: baixado)
            })
        }.resume()
    }

    /// De 1 em 1 MB, até o iPhone fechar o teclado: o último aviso mostra o limite dele
    private static func sobe(_ id: String) {
        DispatchQueue.global().async {
            guard Memoria.livre > 0 else {
                termina(id, "este aparelho não diz o limite (simulador?): \(Memoria.texto)")
                return
            }
            conta("no começo: \(Memoria.texto)", anota: true)
            for n in 1...2000 {
                peso.poe()
                conta("+\(n) MB: \(Memoria.texto)")
            }
            termina(id, "o iPhone deixou usar 2000 MB: \(Memoria.texto)")
        }
    }
}

/// Memória ocupada à toa, para o teclado do teste ficar com tão pouca quanto o do KEYCON.
private final class Peso {
    private var blocos: [UnsafeMutableRawPointer] = []
    private let trava = NSLock()

    func poe() {
        guard let bloco = mmap(nil, 1 << 20, PROT_READ | PROT_WRITE, MAP_ANON | MAP_PRIVATE, -1, 0), bloco != MAP_FAILED else { return }
        arc4random_buf(bloco, 1 << 20)
        trava.lock()
        blocos.append(bloco)
        trava.unlock()
    }

    func enche(ate livre: Int) {
        guard livre > 0, Memoria.livre > 0 else { return }
        while Memoria.livre > livre, blocos.count < 2000 { poe() }
    }

    func solta() {
        trava.lock()
        blocos.forEach { munmap($0, 1 << 20) }
        blocos = []
        trava.unlock()
    }
}

private enum Memoria {
    /// MB que ainda cabem (0 = o iPhone não diz)
    static var livre: Int { Int(os_proc_available_memory() / 1_048_576) }

    static var usada: Int {
        var info = task_vm_info_data_t()
        var quantos = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
        let foi = withUnsafeMutablePointer(to: &info) {
            $0.withMemoryRebound(to: integer_t.self, capacity: Int(quantos)) {
                task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &quantos)
            }
        }
        return foi == KERN_SUCCESS ? Int(info.phys_footprint / 1_048_576) : -1
    }

    static var texto: String { "usa \(usada) MB, livre \(livre) MB" }
}

/// O pico de memória de um passo, medido o tempo todo.
private final class Medidor {
    private let usava = Memoria.usada, sobrava = Memoria.livre
    private var pico = 0, minimo = Int.max, andamento = 0.0, rodando = true
    private let trava = NSLock()

    init() {
        pico = usava
        minimo = sobrava
        Thread.detachNewThread { [self] in
            while mede() { usleep(5000) }
        }
    }

    func olha(_ fracao: Double) {
        trava.lock()
        andamento = fracao
        trava.unlock()
    }

    private func mede() -> Bool {
        let agora = Memoria.usada, livre = Memoria.livre
        trava.lock()
        defer { trava.unlock() }
        pico = max(pico, agora)
        minimo = min(minimo, livre)
        return rodando
    }

    func para() -> String {
        _ = mede()
        trava.lock()
        defer { trava.unlock() }
        rodando = false
        return "usava \(usava) → pico \(pico) MB (+\(pico - usava))|livre \(sobrava) → mínimo \(minimo) MB"
    }
}
