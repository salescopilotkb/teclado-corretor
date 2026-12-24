import AVFoundation
import UIKit

/// O papel do WhatsApp num iPhone de verdade: um campo que aceita colar vídeo e mostra o que chegou.
/// Também entrega os vídeos ao teclado, passa os pedidos e anota o que ele conta.
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = Tela()
        window?.makeKeyAndVisible()
        application.isIdleTimerDisabled = true
        return true
    }
}

final class Campo: UITextView {
    var colou: (() -> Void)?

    override func canPerformAction(_ action: Selector, withSender sender: Any?) -> Bool {
        action == #selector(paste(_:)) || super.canPerformAction(action, withSender: sender)
    }

    override func paste(_ sender: Any?) { colou?() }
}

final class Tela: UIViewController {
    private let estado = UILabel(), vivo = UILabel(), registro = UILabel()
    private let campo = Campo()
    private let pasta = FileManager.default.temporaryDirectory.appendingPathComponent("videos", isDirectory: true)
    private lazy var servidor = Servidor(pasta: pasta)
    private var linhas: [String] = []

    // O teclado: quem é, quando falou, o que contou por último
    private var pid = 0, ultimaVez = Date.distantPast, acesso = false
    private var batida = "", passo = ""
    private var indice = -1
    /// O pedido que o teclado ainda não pegou, e o que ele está fazendo
    private var pedido: [String: Any]?
    private var fazendo: (caso: Caso, pid: Int)?
    private var inicio = Date()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        try? FileManager.default.createDirectory(at: pasta, withIntermediateDirectories: true)
        for (rotulo, id) in [(estado, "estado"), (vivo, "vivo"), (registro, "registro")] {
            rotulo.accessibilityIdentifier = id
            rotulo.numberOfLines = id == "registro" ? 4 : 0
            rotulo.font = .systemFont(ofSize: 11)
            rotulo.text = "-"
        }
        campo.accessibilityIdentifier = "campo"
        campo.font = .systemFont(ofSize: 18)
        campo.layer.borderWidth = 1
        campo.autocorrectionType = .no
        campo.colou = { [weak self] in self?.colou() }
        campo.heightAnchor.constraint(equalToConstant: 70).isActive = true
        let botoes = UIStackView(arrangedSubviews: [
            botao("ajustes") { UIApplication.shared.open(URL(string: UIApplication.openSettingsURLString)!) },
            botao("proximo") { [weak self] in self?.proximo() },
            botao("repete") { [weak self] in self?.indice -= 1; self?.proximo() },
            botao("pula") { [weak self] in self?.indice += 1 },
            botao("fechar") { [weak self] in self?.campo.resignFirstResponder() },
        ])
        botoes.distribution = .fillEqually
        let pilha = UIStackView(arrangedSubviews: [botoes, vivo, campo, estado, registro])
        pilha.axis = .vertical
        pilha.spacing = 8
        pilha.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(pilha)
        NSLayoutConstraint.activate([
            pilha.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 4),
            pilha.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
            pilha.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12),
        ])
        servidor.ouve = { [weak self] caminho, valor in
            var resposta: [String: Any] = [:]
            DispatchQueue.main.sync { resposta = self?.ouviu(caminho, valor) ?? [:] }
            return resposta
        }
        servidor.liga()
        NotificationCenter.default.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in
            self?.servidor.religa()
        }
        Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in self?.confere() }
        // Os vídeos só quando o robô pedir: a primeira abertura é para ligar o teclado em Ajustes
        if ProcessInfo.processInfo.arguments.contains("-videos") { preparaVideos() } else { estado.text = "pronto" }
    }

    private func preparaVideos() {
        estado.text = "preparando os vídeos"
        var nome = utsname()
        uname(&nome)
        let aparelho = withUnsafeBytes(of: &nome.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
        let memoria = ProcessInfo.processInfo.physicalMemory / 1_048_576
        anota("aparelho \(aparelho) iOS \(UIDevice.current.systemVersion), \(memoria) MB de memória")
        DispatchQueue.global(qos: .userInitiated).async { [pasta] in
            Videos.faz(em: pasta) { texto in DispatchQueue.main.async { self.anota(texto) } }
            DispatchQueue.main.async { self.estado.text = "pronto" }
        }
    }

    private func botao(_ titulo: String, _ toque: @escaping () -> Void) -> UIButton {
        let botao = UIButton(type: .system, primaryAction: UIAction(title: titulo) { _ in toque() })
        botao.accessibilityIdentifier = titulo
        return botao
    }

    private func anota(_ texto: String) {
        linhas.append(texto)
        NSLog("LAB|%@", texto)
        // O robô lê tudo pelo valor; na tela aparecem só as últimas
        registro.text = linhas.suffix(3).joined(separator: "\n")
        registro.accessibilityValue = linhas.joined(separator: "\n")
    }

    // MARK: O teclado

    private func proximo() {
        indice += 1
        guard indice < Caso.todos.count else { estado.text = "fim"; return }
        let caso = Caso.todos[indice]
        estado.text = "rodando \(caso.id)"
        passo = ""
        inicio = Date()
        fazendo = nil
        pedido = [
            "id": caso.id, "tipo": caso.tipo.rawValue, "video": "\(caso.id)/\(Videos.arquivo(caso.video))",
            "forma": caso.forma, "livre": caso.livre, "original": caso.original,
        ]
    }

    private func ouviu(_ caminho: String, _ valor: [String: Any]) -> [String: Any] {
        ultimaVez = Date()
        switch caminho {
        case "vivo":
            let novo = valor["pid"] as? Int ?? 0
            if novo != pid { anota("teclado aberto: pid \(novo), acesso total \(valor["acesso"] ?? "?"), \(valor["memoria"] ?? "?")") }
            pid = novo
            acesso = valor["acesso"] as? Bool ?? false
            // Outro teclado respondeu: o que fazia o pedido não existe mais
            if let antes = fazendo, antes.pid != novo { fechou(antes.caso) }
            batida = "\(valor["memoria"] ?? "?")"
            guard let agora = pedido, indice >= 0, indice < Caso.todos.count else { return [:] }
            pedido = nil
            fazendo = (caso: Caso.todos[indice], pid: novo)
            return agora
        case "passo":
            passo = "\(valor["texto"] ?? "?")"
            if valor["anota"] as? Bool == true { anota("  \(passo)") }
        case "fim":
            guard let caso = fazendo?.caso, valor["id"] as? String == caso.id else { return [:] }
            fazendo = nil
            termina("feito \(caso.id)|\(valor["texto"] ?? "?")")
        default: break
        }
        return [:]
    }

    private func termina(_ texto: String) {
        anota(texto)
        estado.text = texto
    }

    private func confere() {
        let idade = Date().timeIntervalSince(ultimaVez)
        vivo.text = (idade < 2.5 ? "vivo \(pid)" : "parado") + " acesso total: \(acesso) \(batida)"
        // O teclado avisa que está vivo três vezes por segundo, de um lugar que não trava com o resto
        guard let agora = fazendo, idade > 8, UIApplication.shared.applicationState == .active, !agora.caso.sai else { return }
        fechou(agora.caso)
    }

    private func fechou(_ caso: Caso) {
        fazendo = nil
        termina("fechou \(caso.id)|o iPhone fechou o teclado antes dos \(Int(Date().timeIntervalSince(inicio))) s|última memória: \(batida)|último passo: \(passo)")
    }

    // MARK: Colar

    private func colou() {
        let id = indice >= 0 && indice < Caso.todos.count ? Caso.todos[indice].id : "?"
        estado.text = "colando \(id)"
        let area = UIPasteboard.general, tipos = area.types, comeco = Date()
        guard let item = area.itemProviders.first, let tipo = item.registeredTypeIdentifiers.first else {
            termina("colado \(id)|NADA: \(tipos.joined(separator: ","))")
            return
        }
        item.loadFileRepresentation(forTypeIdentifier: tipo) { arquivo, erro in
            // O arquivo some quando esta função termina
            let texto = arquivo.map { "\($0.pathExtension) \(Videos.descreve($0))" } ?? "ERRO \(erro.map { "\($0)" } ?? "?")"
            let segundos = Date().timeIntervalSince(comeco)
            DispatchQueue.main.async { self.termina("colado \(id)|\(texto)|\(tipo)|\(String(format: "%.1f", segundos)) s") }
        }
    }
}
