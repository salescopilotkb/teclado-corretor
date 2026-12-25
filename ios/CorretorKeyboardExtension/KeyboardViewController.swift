import UIKit
import UIKit.UIGestureRecognizerSubclass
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
 * ⚠️ O iPhone fecha o teclado que passa do limite de memória (~50–80 MB; a Apple não
 *    publica o número, KeyconPerf.m mede no aparelho). Use Hermes, bundle enxuto (sem
 *    libs de mapa/vídeo) e evite imagens grandes.
 */
final class KeyboardViewController: UIInputViewController {

    /// Usado pelo KeyboardBridge (NativeModule) para chegar ao textDocumentProxy.
    static weak var shared: KeyboardViewController?

    /**
     * O teclado está na tela, com o campo de texto dele. Ao sair, o iPhone solta o campo por conta
     * própria. As duas quedas relatadas (20 e 21/12/2026) foram consultas ao texto com ele escondido.
     * O JS continua rodando com o teclado escondido, então quem barra é o KeyboardBridge.onField.
     */
    private(set) var hasField = false

    /**
     * ABRIR APPS PELO TECLADO (WhatsApp na conversa do cliente, o app KEYCON na tela certa).
     * A regra 4.4.1 da Apple diz que teclado não abre outros apps; decidimos abrir mesmo
     * assim (2026-12-02). Se a Apple recusar, troque para `false` e envie de novo: os botões
     * voltam ao jeito antigo sozinhos (o JS lê este valor). Backup do código de antes:
     * tag git `backup-ios-antes-abrir-apps`.
     */
    static let opensApps = true

    /**
     * Um só React Native para o teclado inteiro, como no Android: o iPhone cria um
     * KeyboardViewController novo a cada vez que o teclado aparece. Antes cada um
     * criava o seu RCTBridge (os antigos ficavam na memória até o iPhone derrubar o
     * teclado e voltar para o da Apple) e a tela recomeçava do zero (o cadastro
     * aberto se perdia ao sair para copiar um link). Agora o mesmo bridge e a mesma
     * tela passam de um para o outro, com tudo como estava.
     */
    private static var sharedBridge: RCTBridge?
    private static var sharedRootView: RCTRootView?
    private static let bridgeDelegate = KeyconBridgeDelegate()

    private var heightConstraint: NSLayoutConstraint?
    private let baseNormalHeight: CGFloat = 350
    /// Tamanho das teclas (Configurações do teclado): pontos a mais ou a menos no teclado
    /// de letras. Fica gravado para o teclado já abrir no tamanho certo.
    private var keySizeExtra = CGFloat(UserDefaults.standard.double(forKey: "keycon.keySizeExtra"))
    /// Topo do teclado (setinha de esconder o menu): a faixa da setinha a mais e, com o
    /// menu escondido, a altura dele a menos. Igual ao setTopAdjust do Android.
    private var topAdjust = CGFloat(UserDefaults.standard.double(forKey: "keycon.topAdjust"))
    /// Largura do teclado na tela, para saber se o iPhone está deitado (0 = ainda não medida).
    private var laidOutWidth: CGFloat = 0
    /**
     * O tamanho da tela na posição em que o teclado está. Girando com ele aberto, o iPhone
     * demora a atualizar `UIScreen.main.bounds` na extensão, e o teclado ficava com a altura
     * da posição anterior: no iPhone, quem diz se está deitado é a largura do próprio teclado.
     */
    private var screenSize: CGSize {
        let bounds = UIScreen.main.bounds.size
        guard laidOutWidth > 0, UIDevice.current.userInterfaceIdiom == .phone else { return bounds }
        let short = min(bounds.width, bounds.height)
        let long = max(bounds.width, bounds.height)
        return laidOutWidth > short + 1 ? CGSize(width: long, height: short) : CGSize(width: short, height: long)
    }
    /// Teclado de letras: em pé, 350 (+ o tamanho das teclas; iPad um pouco mais).
    /// Deitado, 60% da tela (com piso e teto): antes ficava com 350 e cobria a conversa.
    private var normalHeight: CGFloat {
        let pad: CGFloat = UIDevice.current.userInterfaceIdiom == .pad ? 60 : 0
        let portrait = max(200, baseNormalHeight + pad + keySizeExtra + topAdjust)
        let bounds = screenSize
        guard bounds.width > bounds.height else { return portrait }
        let wanted = bounds.height * 0.6 + keySizeExtra * 0.5 + topAdjust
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
        max(normalHeight, screenSize.height * expandedScreenFraction)
    }

    private var keyboardHeight: CGFloat {
        let screen = screenSize.height
        // O WhatsApp aberto pelo compartilhamento do áudio aparece dentro da área do teclado
        if AudioShare.isOpen { return maxHeight }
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
        _ = Self.limitCaches
        // A altura é a das nossas constraints (sem a faixa do teclado do sistema por cima)
        inputView?.allowsSelfSizing = true

        let rootView: RCTRootView
        if let existing = Self.sharedRootView, Self.sharedBridge?.isValid == true {
            // Teclado reaberto: a mesma tela, do jeito que estava
            existing.removeFromSuperview()
            rootView = existing
        } else {
            Self.sharedBridge?.invalidate()
            guard let bridge = RCTBridge(delegate: Self.bridgeDelegate, launchOptions: nil) else { return }
            Self.sharedBridge = bridge
            rootView = RCTRootView(
                bridge: bridge,
                moduleName: "CorretorKeyboard",
                initialProperties: [
                    "platform": "ios-extension",
                    "hasFullAccess": hasFullAccess
                ]
            )
            Self.sharedRootView = rootView
        }
        // Fundo do teclado embaixo das teclas: nada do fundo cinza do sistema aparece
        // (as cores do canvas do tema escuro e do claro, ver src/keyboard/theme.ts)
        view.backgroundColor = UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? UIColor(red: 0x20 / 255, green: 0x20 / 255, blue: 0x20 / 255, alpha: 1)
                : UIColor(red: 0xE2 / 255, green: 0xE3 / 255, blue: 0xE8 / 255, alpha: 1)
        }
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

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        guard view.bounds.width != laidOutWidth else { return }
        laidOutWidth = view.bounds.width
        heightConstraint?.constant = keyboardHeight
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
        hasField = true
        MediaPasteboard.isOnScreen = true
        // Teclado novo (teste): as teclas esperam o JS reler o campo novo
        KeyconKeysView.current?.keyboardWillAppear()
        forgetField()
        KeyboardBridge.emit("onKeyboardShow", body: [
            "targetPackage": NSNull(), // iOS não expõe o app hospedeiro
            "restarting": false
        ])
    }

    /**
     * O iPhone segura os toques perto das bordas da tela para ver se são um gesto do
     * sistema (voltar, ir para a tela inicial). No teclado isso atrasa as teclas das
     * pontas (Q, A, shift, espaço, apagar) e faz a digitação rápida parecer travada: aqui
     * o toque chega na hora, e os gestos do sistema continuam funcionando.
     */
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        hasField = true
        view.window?.gestureRecognizers?.forEach { $0.delaysTouchesBegan = false }
        if !(view.gestureRecognizers ?? []).contains(where: { $0 is TouchWatcher }) {
            view.addGestureRecognizer(TouchWatcher { [weak self] in
                // Tocou numa tecla: está na tela, mesmo que o iPhone não tenha avisado que voltou
                self?.hasField = true
                self?.boostRefreshRate()
            })
        }
        if !(view.gestureRecognizers ?? []).contains(where: { $0 is OutsideTouchWatcher }) {
            view.addGestureRecognizer(OutsideTouchWatcher())
        }
    }

    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { [.left, .right, .bottom] }

    /// Caches menores que os padrões do React Native (20 MB de fotos abertas): memória no
    /// teclado é pouca, e as miniaturas do Locker e dos produtos são pequenas.
    // MARK: 120 Hz (ProMotion)

    /// Enquanto o dedo está no teclado (e um pouco depois), pede a tela a 120 Hz: o
    /// iPhone também lê os toques nesse ritmo (menos atraso) e as animações ficam lisas,
    /// como no teclado da Apple. Com CADisableMinimumFrameDurationOnPhone no Info.plist.
    private var refreshLink: CADisplayLink?
    private var refreshUntil: CFTimeInterval = 0

    private func boostRefreshRate() {
        refreshUntil = CACurrentMediaTime() + 1.5
        guard refreshLink == nil else { return }
        let link = CADisplayLink(target: self, selector: #selector(refreshTick(_:)))
        if #available(iOS 15.0, *) {
            link.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
        } else {
            link.preferredFramesPerSecond = 120
        }
        link.add(to: .main, forMode: .common)
        refreshLink = link
    }

    @objc private func refreshTick(_ link: CADisplayLink) {
        if link.timestamp > refreshUntil {
            link.invalidate()
            refreshLink = nil
        }
    }

    private static let limitCaches: Void = {
        RCTSetImageCacheLimits(1024 * 1024, 6 * 1024 * 1024)
        URLCache.shared.memoryCapacity = 1024 * 1024
    }()

    /// O iPhone avisou que a memória está acabando: solta o que dá para baixar de novo.
    override func didReceiveMemoryWarning() {
        super.didReceiveMemoryWarning()
        URLCache.shared.removeAllCachedResponses()
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        // Ao reabrir, o teclado volta no tamanho normal (o JS pede de novo o da tela aberta)
        AudioShare.close()
        customHeight = 0
        if heightMode != .normal { setHeightMode(.normal) } else { heightConstraint?.constant = keyboardHeight }
        KeyconKeysView.current?.keyboardWillDisappear()
        leaveField()
        // replaced: o iPhone já abriu outro no lugar deste, e o teclado continua na tela
        let replaced = KeyboardViewController.shared !== self
        if !replaced { MediaPasteboard.isOnScreen = false }
        KeyboardBridge.emit("onKeyboardHide", body: ["replaced": replaced])
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        leaveField()
    }

    /// Saiu da tela: para tudo o que ainda ia ler ou mexer no campo (ver hasField).
    private func leaveField() {
        hasField = false
        pendingFieldChange?.cancel()
        pendingFieldChange = nil
        let dragDone = onDragReady
        forgetField()
        dragDone?()
    }

    // MARK: - (B) Interação com o campo de texto — textDocumentProxy
    // UITextDocumentProxy é o equivalente iOS do InputConnection.

    /// Última edição feita pelo próprio teclado, nesta ou noutra vez que ele abriu (ver fieldChanged).
    private static var lastOwnEdit: CFTimeInterval = 0
    /// Quando a última ficha de produto entrou no campo (-1 = nenhuma, desde que o iPhone ligou o teclado).
    private static var captionEdit: CFTimeInterval = -1

    func insert(_ text: String) {
        Self.lastOwnEdit = CACurrentMediaTime()
        noteInsert(text)
        textDocumentProxy.insertText(text)
    }
    func deleteBackward() {
        Self.lastOwnEdit = CACurrentMediaTime()
        field.deleteBackward()
        textDocumentProxy.deleteBackward()
    }
    func sendEnter() { insert("\n") }

    /// A última ficha de produto que entrou no campo. No disco: vale mesmo se o iPhone fechou o teclado.
    private static var lastCaption: String? {
        get { UserDefaults.standard.string(forKey: "keycon.caption") }
        set { UserDefaults.standard.set(newValue, forKey: "keycon.caption") }
    }

    /// O texto continua logo antes do cursor? O iPhone às vezes só mostra o fim do que há no campo:
    /// vale se for ao menos a última linha do texto (ou um bom pedaço dela).
    private func isBeforeCursor(_ text: String) -> Bool {
        let before = textDocumentProxy.documentContextBeforeInput ?? ""
        let lastLine = text.split(separator: "\n").last?.count ?? 1
        return before.hasSuffix(text) || (before.count >= min(lastLine, 20) && text.hasSuffix(before))
    }

    /**
     * Ficha do produto. Se a pessoa tocou de novo com ela ainda no campo (a foto falhou, o teclado
     * fechou no meio), não repete. Devolve como tirá-la dali, para o Cancelar.
     */
    func insertCaption(_ text: String) -> () -> Void {
        if text != Self.lastCaption || !isBeforeCursor(text) {
            Self.lastCaption = text
            insert(text)
            Self.captionEdit = Self.lastOwnEdit
        } else if (textDocumentProxy.documentContextBeforeInput ?? "").hasSuffix(text) {
            // Já estava ali inteira, de antes de o iPhone fechar o teclado: o Cancelar tira do mesmo jeito
            Self.captionEdit = Self.lastOwnEdit
        }
        return {
            // No teclado que está na tela: ela pode ter fechado e aberto no meio. E só se nada mudou desde
            // que a ficha entrou: o que a pessoa escreveu depois é dela
            guard let onScreen = Self.shared, onScreen.hasField, Self.lastOwnEdit == Self.captionEdit, onScreen.isBeforeCursor(text) else { return }
            onScreen.replaceTextBeforeCursor(text.count, "")
        }
    }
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

    // MARK: - Cursor levado pelo dedo (espaço segurado, teclas nativas)

    /// O texto do campo, guardado conforme a pessoa digita (ver FieldText).
    private var field = FieldText()
    private var drag: CursorDrag?
    private var lens: CursorLens?
    /// O dedo está levando o cursor (o JS só relê o campo no fim).
    private(set) var isDraggingCursor = false
    /// O que o dedo andou enquanto o texto ainda era lido.
    private var pendingDrag = CGPoint.zero
    private var onFieldRead: (() -> Void)?
    private var onDragReady: (() -> Void)?
    private var readSerial = 0

    private var contextBefore: String { textDocumentProxy.documentContextBeforeInput ?? "" }
    private var contextAfter: String { textDocumentProxy.documentContextAfterInput ?? "" }

    /// Antes de escrever: campo vazio (mensagem enviada, conversa nova) começa do zero.
    private func noteInsert(_ text: String) {
        if !textDocumentProxy.hasText { field.reset(whole: true) }
        field.insert(text)
    }

    func beginCursorDrag() {
        isDraggingCursor = true
        pendingDrag = .zero
        drag = nil
        if !textDocumentProxy.hasText {
            field.reset(whole: true)
        } else if !field.locate(before: contextBefore, after: contextAfter) {
            field.reset(before: contextBefore, after: contextAfter)
        }
        let home = field.pos
        readRest(steps: 60) { [weak self] added in
            guard let self = self, self.isDraggingCursor else { return }
            // Volta para onde a pessoa estava (o texto lido acima empurrou a posição)
            self.sendCursor(to: home + added)
            // Largura do texto na caixa do WhatsApp: a tela menos os botões e a figurinha
            self.drag = CursorDrag(text: self.field.text.copy() as! NSString, pos: self.field.pos,
                                   width: max(180, self.view.bounds.width - 174))
            self.openLens()
            let d = self.pendingDrag
            if d != .zero { self.dragCursor(dx: d.x, dy: d.y) }
            if let done = self.onDragReady {
                self.onDragReady = nil
                self.endCursorDrag(done)
            }
        }
    }

    /// Soltou. Se o texto ainda está sendo lido, espera acabar e o cursor voltar para o lugar.
    func endCursorDrag(_ done: @escaping () -> Void) {
        guard isDraggingCursor, drag == nil else {
            isDraggingCursor = false
            drag = nil
            lens?.close()
            lens = nil
            return done()
        }
        onDragReady = done
    }

    /// A mensagem no alto do teclado, no lugar da barra, com o cursor solto do teclado da Apple.
    private func openLens() {
        lens?.removeFromSuperview()
        lens = nil
        guard let drag = drag, let keys = KeyconKeysView.current, field.text.length > 0 else { return }
        let top = keys.convert(keys.bounds, to: view).minY
        let frame = CGRect(x: 6, y: 4, width: view.bounds.width - 12, height: max(top - 8, 92))
        let lens = CursorLens(drag: drag, frame: frame, dark: keys.isDark)
        view.addSubview(lens)
        self.lens = lens
    }

    /// Campo novo: o que estava guardado não vale mais.
    private func forgetField() {
        isDraggingCursor = false
        drag = nil
        lens?.removeFromSuperview()
        lens = nil
        onFieldRead = nil
        onDragReady = nil
        readSerial += 1
        field.reset()
    }

    /// Lê o que o iPhone não mostrou, uma frase por vez (uns 10 ms cada). Digitado agora: nada a ler.
    private func readRest(steps: Int, added: Int = 0, done: @escaping (Int) -> Void) {
        guard steps > 0, !(field.topKnown && field.bottomKnown) else { return done(added) }
        let up = !field.topKnown
        let before = contextBefore, after = contextAfter
        readSerial += 1
        let serial = readSerial
        let started = CACurrentMediaTime()
        var candidate: (before: String, after: String, since: CFTimeInterval)?

        func finish(_ b: String, _ a: String, moved: Bool) {
            readSerial += 1
            onFieldRead = nil
            let length = field.text.length
            field.extend(up: up, before: b, after: a, moved: moved)
            readRest(steps: steps - 1, added: added + (up ? field.text.length - length : 0), done: done)
        }
        func look() {
            guard readSerial == serial else { return }
            let now = CACurrentMediaTime()
            let b = contextBefore, a = contextAfter
            if b != before || a != after {
                switch field.check(up: up, before: b, after: a) {
                case .sure:
                    return finish(b, a, moved: true)
                case .maybe:
                    // Sem letras para comparar: vale se continuar igual por um instante
                    if let c = candidate, c.before == b, c.after == a {
                        if now - c.since > 0.03 { return finish(b, a, moved: true) }
                    } else {
                        candidate = (b, a, now)
                    }
                case .wrong:
                    candidate = nil
                }
            }
            // Não andou: é a ponta do campo
            if now - started > 0.1 { return finish(b, a, moved: false) }
        }
        func poll() {
            look()
            guard readSerial == serial else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.008) { [weak self] in
                guard self != nil else { return }
                poll()
            }
        }
        onFieldRead = look
        textDocumentProxy.adjustTextPosition(byCharacterOffset: field.stepBeyond(up: up))
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.008) { [weak self] in
            guard self != nil else { return }
            poll()
        }
    }

    private func sendCursor(to p: Int) {
        let offset = p - field.pos
        guard offset != 0 else { return }
        field.moved(to: p)
        textDocumentProxy.adjustTextPosition(byCharacterOffset: offset)
    }

    /// O dedo andou `dx`, `dy` pontos: o cursor vai para a letra mais perto do ponteiro.
    func dragCursor(dx: CGFloat, dy: CGFloat) {
        guard drag != nil else {
            pendingDrag.x += dx
            pendingDrag.y += dy
            return
        }
        // Na lupa o ponteiro anda o mesmo tanto que o dedo
        let zoom = lens?.zoom ?? 1
        let target = drag!.move(dx: dx / zoom, dy: dy / zoom)
        lens?.update(drag!)
        sendCursor(to: target)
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

    /// A folha do áudio abriu ou fechou (AudioShare).
    func refreshHeight() {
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

    /// Espaço segurado: uma batida só, firme, como a do teclado da Apple ao virar trackpad
    /// (independe da vibração das teclas, que é uma configuração à parte).
    private lazy var cursorHaptic = UIImpactFeedbackGenerator(style: .medium)
    func prepareCursorHaptic() { cursorHaptic.prepare() }
    func hapticCursorMode() {
        cursorHaptic.impactOccurred(intensity: 1)
        tickHaptic.prepare()
    }

    /// Cada passo do cursor no espaço arrastado: o tique de seleção do iPhone.
    private lazy var tickHaptic = UISelectionFeedbackGenerator()
    func hapticTick() {
        tickHaptic.selectionChanged()
        tickHaptic.prepare()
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
        // prepare: deixa o motor pronto para a próxima tecla (sem ele, a vibração atrasa)
        case 1: tapLight.impactOccurred(); tapLight.prepare()
        case 2: haptic.impactOccurred(); haptic.prepare()
        case 3: tapHeavy.impactOccurred(); tapHeavy.prepare()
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
        Self.lastOwnEdit = CACurrentMediaTime()
        for _ in 0..<max(0, count) {
            field.deleteBackward()
            textDocumentProxy.deleteBackward()
        }
        noteInsert(text)
        textDocumentProxy.insertText(text)
    }

    // O app mudou o texto ou o cursor: o JS confere o contexto da digitação
    override func textDidChange(_ textInput: UITextInput?) {
        super.textDidChange(textInput)
        if isDraggingCursor {
            onFieldRead?()
            return
        }
        fieldChanged()
    }

    override func selectionDidChange(_ textInput: UITextInput?) {
        super.selectionDidChange(textInput)
        if isDraggingCursor { return }
        fieldChanged()
    }

    private var pendingFieldChange: DispatchWorkItem?

    /**
     * O iPhone avisa duas vezes por letra, até das que o próprio teclado digitou. Antes cada
     * aviso ia para o JS (que relia o campo no outro app) e ainda consultava a área de
     * transferência: muito trabalho por tecla. Agora os avisos se juntam num só, e os que
     * vêm logo depois de uma letra nossa esperam a pessoa parar de digitar.
     */
    private func fieldChanged() {
        guard hasField else { return }
        pendingFieldChange?.cancel()
        let own = CACurrentMediaTime() - Self.lastOwnEdit < 0.25
        let work = DispatchWorkItem { [weak self] in
            guard let self = self else { return }
            self.pendingFieldChange = nil
            KeyboardBridge.emit("onSelectionChange", body: [:])
            self.checkClipboardChange()
        }
        pendingFieldChange = work
        DispatchQueue.main.asyncAfter(deadline: .now() + (own ? 0.45 : 0.03), execute: work)
    }
}

// MARK: - Abrir links e apps (ver KeyboardViewController.opensApps)
extension KeyboardViewController {
    /**
     * Abre um link fora do teclado (WhatsApp, o app KEYCON). O iPhone não dá ao teclado
     * o UIApplication.open: sobe pela cadeia de respostas até o UIApplication e chama o
     * openURL:options:completionHandler: pelo runtime do Objective-C.
     */
    func openExternal(_ url: URL) -> Bool {
        guard Self.opensApps else { return false }
        let selector = NSSelectorFromString("openURL:options:completionHandler:")
        guard let appClass = NSClassFromString("UIApplication") else { return false }
        var responder: UIResponder? = self
        while let current = responder {
            if current.isKind(of: appClass), current.responds(to: selector),
               let method = class_getInstanceMethod(type(of: current), selector) {
                typealias OpenFn = @convention(c) (AnyObject, Selector, NSURL, NSDictionary, AnyObject?) -> Void
                let open = unsafeBitCast(method_getImplementation(method), to: OpenFn.self)
                open(current, selector, url as NSURL, NSDictionary(), nil)
                return true
            }
            responder = current.next
        }
        return false
    }

    /// Topo do teclado (setinha do menu), em pontos; fica gravado.
    func setTopAdjust(_ value: CGFloat) {
        let v = min(max(value, -200), 60)
        guard v != topAdjust else { return }
        topAdjust = v
        UserDefaults.standard.set(Double(v), forKey: "keycon.topAdjust")
        heightConstraint?.constant = keyboardHeight
        view.setNeedsLayout()
        view.layoutIfNeeded()
    }

    /**
     * Tem texto copiado? Para o botão "Colar" na faixa do corretor (como no Android).
     * Não lê o texto (ler faria o iPhone perguntar "Permitir colar?" a cada vez): só
     * vê se há texto e quando a cópia mudou. `at` = quando o teclado viu a cópia nova.
     */
    func clipboardInfo() -> [String: Any]? {
        guard hasFullAccess else { return nil }
        let board = UIPasteboard.general
        guard board.hasStrings else { return nil }
        let defaults = UserDefaults.standard
        if defaults.integer(forKey: "keycon.clipCount") != board.changeCount {
            defaults.set(board.changeCount, forKey: "keycon.clipCount")
            defaults.set(Date().timeIntervalSince1970 * 1000, forKey: "keycon.clipAt")
        }
        return ["kind": "text", "text": "", "sensitive": true, "at": defaults.double(forKey: "keycon.clipAt")]
    }

    /// A pessoa copiou algo com o teclado aberto: avisa o JS (aparece o "Colar").
    func checkClipboardChange() {
        guard hasFullAccess else { return }
        guard UIPasteboard.general.changeCount != UserDefaults.standard.integer(forKey: "keycon.clipCount"),
              let info = clipboardInfo() else { return }
        KeyboardBridge.emit("onClipboard", body: info)
    }

    /// Cola no campo o texto copiado (botão Colar do teclado). Precisa do Acesso Total.
    func pasteText() -> Bool {
        guard hasFullAccess, UIPasteboard.general.hasStrings,
              let text = UIPasteboard.general.string, !text.isEmpty else { return false }
        textDocumentProxy.insertText(text)
        return true
    }
}

/// Fonte do JavaScript do teclado (um objeto que dura o processo todo, como o bridge).
final class KeyconBridgeDelegate: NSObject, RCTBridgeDelegate {
    func sourceURL(for bridge: RCTBridge) -> URL? {
        #if DEBUG
        return RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
        #else
        return Bundle.main.url(forResource: "main", withExtension: "jsbundle")
        #endif
    }
}

/// Só observa: avisa que um dedo encostou no teclado, sem atrasar nem tomar o toque de ninguém.
private final class TouchWatcher: UIGestureRecognizer {
    private let onTouch: () -> Void

    init(onTouch: @escaping () -> Void) {
        self.onTouch = onTouch
        super.init(target: nil, action: nil)
        cancelsTouchesInView = false
        delaysTouchesBegan = false
        delaysTouchesEnded = false
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        onTouch()
        state = .failed
    }

    override func canPrevent(_ preventedGestureRecognizer: UIGestureRecognizer) -> Bool { false }
    override func canBePrevented(by preventingGestureRecognizer: UIGestureRecognizer) -> Bool { false }
}

/**
 * Teclado novo (teste): avisa as teclas nativas (KeyconKeysView) quando um dedo toca FORA
 * delas (barra de sugestões, menu). Enquanto o JS não tratar esse toque, as letras vão
 * para ele em vez de entrar direto: a sugestão escolhida entra antes da próxima letra.
 * Só observa, sem atrasar nem tomar o toque de ninguém; desiste na hora quando o toque é
 * nas próprias teclas (ou o teclado novo está desligado).
 */
private final class OutsideTouchWatcher: UIGestureRecognizer {
    private var tracked = Set<ObjectIdentifier>()

    init() {
        super.init(target: nil, action: nil)
        cancelsTouchesInView = false
        delaysTouchesBegan = false
        delaysTouchesEnded = false
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        guard let keys = KeyconKeysView.current, keys.window != nil else {
            state = .failed
            return
        }
        for t in touches where !(t.view?.isDescendant(of: keys) ?? false) {
            tracked.insert(ObjectIdentifier(t))
            keys.outsideTouchBegan()
        }
        if tracked.isEmpty { state = .failed }
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) { end(touches) }
    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) { end(touches) }

    private func end(_ touches: Set<UITouch>) {
        for t in touches where tracked.remove(ObjectIdentifier(t)) != nil {
            KeyconKeysView.current?.outsideTouchEnded()
        }
        if tracked.isEmpty { state = .failed }
    }

    override func reset() {
        super.reset()
        for _ in tracked { KeyconKeysView.current?.outsideTouchEnded() }
        tracked = []
    }

    override func canPrevent(_ preventedGestureRecognizer: UIGestureRecognizer) -> Bool { false }
    override func canBePrevented(by preventingGestureRecognizer: UIGestureRecognizer) -> Bool { false }
}
