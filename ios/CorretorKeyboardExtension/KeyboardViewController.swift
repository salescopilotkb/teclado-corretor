import UIKit
import AudioToolbox
// React Native: cabeçalhos pelo CorretorKeyboardExtension-Bridging-Header.h

/**
 * KeyboardViewController — iOS Custom Keyboard Extension
 * ---------------------------------------------------------------------------
 * Equivalente iOS do CustomKeyboardService. Roda em um PROCESSO SEPARADO do
 * app principal (extensão), portanto:
 *   • Precisa de seu próprio RCTBridge (o JS bundle é carregado aqui também).
 *   • Dados do app são compartilhados via App Group (MMKV com AppGroup).
 *   • Info.plist da extensão: RequestsOpenAccess = YES (rede + clipboard).
 *
 * ⚠️ Limite de memória de extensões de teclado (~50–70 MB). Use Hermes,
 *    bundle enxuto (sem libs de mapa/vídeo) e evite imagens grandes.
 */
final class KeyboardViewController: UIInputViewController {

    /// Usado pelo KeyboardBridge (NativeModule) para chegar ao textDocumentProxy.
    static weak var shared: KeyboardViewController?

    private var bridge: RCTBridge?
    private var heightConstraint: NSLayoutConstraint?
    private let baseNormalHeight: CGFloat = 350
    /// Tamanho das teclas (Configurações do teclado): pontos a mais ou a menos no teclado
    /// de letras. Fica gravado para o teclado já abrir no tamanho certo.
    private var keySizeExtra = CGFloat(UserDefaults.standard.double(forKey: "keycon.keySizeExtra"))
    /// Teclado de letras: em pé, 350 (+ o tamanho das teclas; iPad um pouco mais).
    /// Deitado, 60% da tela (com piso e teto): antes ficava com 350 e cobria a conversa.
    private var normalHeight: CGFloat {
        let pad: CGFloat = UIDevice.current.userInterfaceIdiom == .pad ? 60 : 0
        let portrait = baseNormalHeight + pad + keySizeExtra
        let bounds = UIScreen.main.bounds
        guard bounds.width > bounds.height else { return portrait }
        let wanted = bounds.height * 0.6 + keySizeExtra * 0.5
        let cap = max(200, min(portrait, bounds.height * 0.72))
        return min(max(wanted, 200), cap)
    }

    /// Tamanho do teclado, pedido pelo JS (KeyboardBridge.setHeightMode), como no Android:
    /// normal, intermediário (Atalhos), tela grande (Agenda, CRM, formulários) ou
    /// tradução (o normal + a faixa da tradução, sem cobrir a conversa).
    enum HeightMode: String {
        case normal, tall, expanded, translate
    }
    private var heightMode: HeightMode = .normal
    /// Fração da tela no modo expandido e o máximo da barrinha de puxar: deixa uma
    /// faixa do app visível em cima, com o contato do cliente à vista (era 0.8).
    private let expandedScreenFraction: CGFloat = 0.77

    /// Altura exata pedida pelo JS (barrinha de puxar das abas, tradução que cresce
    /// com o texto). 0 = a do heightMode. Fica entre a do teclado normal e a máxima.
    private var customHeight: CGFloat = 0

    /// O maior que o teclado pode ficar (deixa uma faixa do app visível em cima).
    private var maxHeight: CGFloat {
        max(normalHeight, UIScreen.main.bounds.height * expandedScreenFraction)
    }

    private var keyboardHeight: CGFloat {
        let screen = UIScreen.main.bounds.height
        if customHeight > 0 { return min(max(customHeight, normalHeight), maxHeight) }
        switch heightMode {
        case .normal: return normalHeight
        case .tall: return min(max(screen * 0.5, normalHeight + 90), maxHeight)
        case .expanded: return max(normalHeight, screen * expandedScreenFraction)
        case .translate: return min(normalHeight + 104, screen * expandedScreenFraction)
        }
    }

    /// Vibração de "pegou o item" (segurar para arrastar no menu). Sem Acesso Total o iOS ignora.
    private lazy var haptic = UIImpactFeedbackGenerator(style: .medium)

    override func viewDidLoad() {
        super.viewDidLoad()
        KeyboardViewController.shared = self

        guard let bridge = RCTBridge(delegate: self, launchOptions: nil) else { return }
        self.bridge = bridge

        let rootView = RCTRootView(
            bridge: bridge,
            moduleName: "CorretorKeyboard",
            initialProperties: [
                "platform": "ios-extension",
                "hasFullAccess": hasFullAccess
            ]
        )
        rootView.backgroundColor = .clear
        rootView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(rootView)

        NSLayoutConstraint.activate([
            rootView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            rootView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            rootView.topAnchor.constraint(equalTo: view.topAnchor),
            rootView.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])

        // Prioridade 999 evita conflito com a constraint de altura do sistema.
        let h = view.heightAnchor.constraint(equalToConstant: keyboardHeight)
        h.priority = UILayoutPriority(999)
        h.isActive = true
        heightConstraint = h
    }

    override func updateViewConstraints() {
        super.updateViewConstraints()
        if heightConstraint == nil {
            let h = view.heightAnchor.constraint(equalToConstant: keyboardHeight)
            h.priority = UILayoutPriority(999)
            h.isActive = true
            heightConstraint = h
        } else {
            heightConstraint?.constant = keyboardHeight
        }
    }

    /// Girou o celular: a altura muda junto (deitado o teclado é mais baixo).
    override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
        super.viewWillTransition(to: size, with: coordinator)
        coordinator.animate(alongsideTransition: { _ in
            self.heightConstraint?.constant = self.keyboardHeight
        }, completion: { _ in
            self.heightConstraint?.constant = self.keyboardHeight
        })
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        KeyboardBridge.emit("onKeyboardShow", body: [
            "targetPackage": NSNull(), // iOS não expõe o app hospedeiro
            "restarting": false
        ])
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        // Ao reabrir, o teclado volta no tamanho normal (o JS pede de novo o da tela aberta)
        customHeight = 0
        if heightMode != .normal { setHeightMode(.normal) } else { heightConstraint?.constant = keyboardHeight }
        KeyboardBridge.emit("onKeyboardHide", body: [:])
    }

    // MARK: - (B) Interação com o campo de texto — textDocumentProxy
    // UITextDocumentProxy é o equivalente iOS do InputConnection.

    func insert(_ text: String) { textDocumentProxy.insertText(text) }
    func deleteBackward() { textDocumentProxy.deleteBackward() }
    func sendEnter() { textDocumentProxy.insertText("\n") }
    /// Espaço arrastado: anda com o cursor (negativo = para a esquerda).
    func moveCursor(_ offset: Int) { textDocumentProxy.adjustTextPosition(byCharacterOffset: offset) }

    /// Espaço arrastado para cima/baixo: sobe ou desce linhas, mantendo a coluna. O iPhone
    /// só dá o texto perto do cursor, então segue as quebras de linha que ele mostra.
    func moveCursorLines(_ lines: Int) {
        guard lines != 0 else { return }
        let before = Array(textDocumentProxy.documentContextBeforeInput ?? "")
        let after = Array(textDocumentProxy.documentContextAfterInput ?? "")
        let column = before.count - ((before.lastIndex(of: "\n") ?? -1) + 1)
        var offset = 0
        if lines < 0 {
            var end = before.count  // posição atual
            var col = column
            for _ in 0..<(-lines) {
                // Já na primeira linha: vai para o começo do texto
                guard let nl = before[..<end].lastIndex(of: "\n") else { offset -= end; break }
                let prevStart = (before[..<nl].lastIndex(of: "\n") ?? -1) + 1
                let prevLen = nl - prevStart
                let target = prevStart + min(col, prevLen)
                offset -= end - target
                end = target
                col = target - prevStart
            }
            offset = max(offset, -before.count)
        } else {
            var pos = 0  // posição no texto depois do cursor
            var col = column
            for _ in 0..<lines {
                guard let nlRel = after[pos...].firstIndex(of: "\n") else { offset = after.count; break }
                let nextStart = nlRel + 1
                let nextEnd = after[nextStart...].firstIndex(of: "\n") ?? after.count
                let target = min(nextStart + col, nextEnd)
                offset = target
                col = target - nextStart
                pos = target
            }
        }
        if offset != 0 { textDocumentProxy.adjustTextPosition(byCharacterOffset: offset) }
    }
    func switchKeyboard() { advanceToNextInputMode() }

    /// Expande o teclado para quase a tela toda (ou volta ao normal).
    func setExpanded(_ value: Bool) {
        setHeightMode(value ? .expanded : .normal)
    }

    func setHeightMode(_ mode: HeightMode) {
        heightMode = mode
        heightConstraint?.constant = keyboardHeight
        view.setNeedsLayout()
        view.layoutIfNeeded()
    }

    /// Altura exata em pontos (dp); 0 = volta à do heightMode.
    func setCustomHeight(_ value: CGFloat) {
        customHeight = value > 0 ? value : 0
        heightConstraint?.constant = keyboardHeight
        view.setNeedsLayout()
        view.layoutIfNeeded()
    }

    /// Altura do teclado de letras e a maior possível, para o JS limitar a barrinha.
    func heights() -> [String: CGFloat] {
        ["normal": normalHeight, "max": maxHeight]
    }

    func hapticLongPress() {
        haptic.impactOccurred()
    }

    /// Modo cursor ligado (espaço arrastado): o toque duplo de "pronto" do iPhone,
    /// diferente da vibração das teclas e do segurar.
    private lazy var cursorHaptic = UINotificationFeedbackGenerator()
    func hapticCursorMode() {
        cursorHaptic.notificationOccurred(.success)
    }

    func setKeySizeExtra(_ value: CGFloat) {
        let v = min(max(value, -80), 200)
        guard v != keySizeExtra else { return }
        keySizeExtra = v
        UserDefaults.standard.set(Double(v), forKey: "keycon.keySizeExtra")
        heightConstraint?.constant = keyboardHeight
        view.setNeedsLayout()
        view.layoutIfNeeded()
    }

    private lazy var tapLight = UIImpactFeedbackGenerator(style: .light)
    private lazy var tapHeavy = UIImpactFeedbackGenerator(style: .heavy)

    /// Vibração (0 nenhuma, 1 fraca, 2 média, 3 forte) e som ("" = sem som) de uma tecla.
    /// Sem o Acesso Total o iOS ignora os dois.
    func keyFeedback(_ level: Int, _ sound: String) {
        if !sound.isEmpty {
            AudioServicesPlaySystemSound(sound == "delete" ? 1155 : (sound == "space" || sound == "enter") ? 1156 : 1104)
        }
        switch level {
        case 1: tapLight.impactOccurred()
        case 2: haptic.impactOccurred()
        case 3: tapHeavy.impactOccurred()
        default: break
        }
    }

    /// Texto antes do cursor + tipo do campo (mesmos códigos do Android: email,
    /// link e senha não recebem maiúscula automática nem sugestões).
    func inputContext() -> [String: Any] {
        let proxy = textDocumentProxy
        var inputType = 1 // texto
        switch proxy.keyboardType {
        case .emailAddress?: inputType = 0x21
        case .URL?, .webSearch?: inputType = 0x11
        case .numberPad?, .decimalPad?, .phonePad?, .numbersAndPunctuation?: inputType = 2
        default: break
        }
        if proxy.isSecureTextEntry == true { inputType = 0x81 }
        let before = proxy.documentContextBeforeInput ?? ""
        // Cursor no meio de uma palavra: a correção troca a palavra inteira (antes + depois)
        let after = proxy.documentContextAfterInput ?? ""
        return ["before": String(before.suffix(200)), "after": String(after.prefix(60)), "inputType": inputType]
    }

    /// Troca os `count` caracteres antes do cursor por `text` (sugestões).
    func replaceTextBeforeCursor(_ count: Int, _ text: String) {
        for _ in 0..<max(0, count) { textDocumentProxy.deleteBackward() }
        textDocumentProxy.insertText(text)
    }

    // O app mudou o texto ou o cursor: o JS confere o contexto da digitação
    override func textDidChange(_ textInput: UITextInput?) {
        super.textDidChange(textInput)
        KeyboardBridge.emit("onSelectionChange", body: [:])
    }

    override func selectionDidChange(_ textInput: UITextInput?) {
        super.selectionDidChange(textInput)
        KeyboardBridge.emit("onSelectionChange", body: [:])
    }
}

// MARK: - RCTBridgeDelegate
extension KeyboardViewController: RCTBridgeDelegate {
    func sourceURL(for bridge: RCTBridge) -> URL? {
        #if DEBUG
        return RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
        #else
        return Bundle.main.url(forResource: "main", withExtension: "jsbundle")
        #endif
    }
}
