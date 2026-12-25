import UIKit
import UIKit.UIGestureRecognizerSubclass

/**
 * TECLAS DO iPHONE — Configurações do teclado › "Teclas do iPhone" (ligado por padrão).
 *
 * As teclas de letras desenhadas e tocadas pelo próprio iPhone (UIKit), sem esperar o
 * JavaScript: o balão, a vibração e a letra no campo saem no mesmo quadro do toque,
 * como no teclado da Apple. O resto do teclado (barra de sugestões, menu, abas) continua
 * em React Native, e o JS continua sendo o "cérebro": corretor, separação de palavras,
 * atalhos, maiúscula automática, aprender palavras (src/keyboard/components/TypingKeyboard.tsx).
 *
 * O desenho vem do JS no `config` (buildIphoneRows, iphoneKeyColors): as teclas nos mesmos
 * lugares, tamanhos e cores do teclado da Apple.
 *
 * Como os dois conversam sem nunca embaralhar o texto:
 *  - cada tecla vira um evento numerado para o JS ("onNativeKey", com `seq`);
 *  - letras comuns e o ⌫ simples entram NA HORA no campo (`applied: true`) e o JS só
 *    atualiza a cópia dele;
 *  - o espaço entra na hora quando o JS já deixou pronto o que fazer com a palavra
 *    (`hint.space`: corrigir, separar, trocar o atalho ou só pôr o espaço);
 *  - o resto (pontuação que gruda, enter, ⌫ logo depois de uma correção...) vai para o
 *    JS decidir (`applied: false`), e as teclas seguintes esperam por ele;
 *  - depois de cada evento o JS responde com o estado dele (`applyHint`, mesmo `seq`).
 *    Tecla só entra direto se o JS já viu tudo o que veio antes.
 *  - toque fora das teclas (barra de sugestões, menu) também espera o JS: a sugestão
 *    escolhida entra antes da próxima letra.
 */
@objc(KeyconKeysView)
final class KeyconKeysView: UIView {

    /// O teclado novo na tela (o KeyboardBridge e o KeyboardViewController falam com ele).
    static weak var current: KeyconKeysView?

    // MARK: - Modelo (vem do JS)

    enum Kind: String {
        case char
        case fn = "func"
        case space
        case enter
    }

    enum Shift: String {
        case off, once, lock
    }

    enum Action {
        case char(String)
        case shift
        case delete
        case mode(String)
        case space
        case emoji
        case enter
        case ignore
    }

    struct Key {
        let id: String
        let label: String
        let icon: String?
        let kind: Kind
        let flex: CGFloat
        let action: Action
        /// Letra base (minúscula): maiúscula pelo shift, acentos e "tecla invisível".
        let letter: String?
        /// A letra como chave do dicionário ("ñ" → "n").
        let letterKey: UInt8?

        var isShift: Bool {
            if case .shift = action { return true }
            return false
        }
    }

    private struct Face {
        let top: UIColor
        let bottom: UIColor
        /// Borda fina da tecla (de cima e de baixo); sem ela, a tecla é lisa.
        var edge: (top: UIColor, bottom: UIColor)?
    }

    private struct Style {
        /// "char", "func", "enter" e as apertadas/ativas ("char.active"...).
        var faces: [String: Face] = [:]
        /// Cor lisa da tecla apertada.
        var pressed: [String: UIColor] = [:]
        var text: UIColor = .white
        var textSecondary: UIColor = .lightGray
        var onPrimary: UIColor = .white
        /// A seta do retorno.
        var enterText: UIColor = .white
        var primary: UIColor = .systemOrange
        /// Fundo do balão e dos acentos (a cor da tecla).
        var popup: UIColor = .darkGray
        var keyRadius: CGFloat = 10
        var popupRadius: CGFloat = 10
        var optionRadius: CGFloat = 8
        var rowGap: CGFloat = 9
        var keyGap: CGFloat = 5
        var padH: CGFloat = 3
        var padTop: CGFloat = 2
        var padBottom: CGFloat = 4
        var fontScale: CGFloat = 1
        var blankOpacity: CGFloat = 0.55
    }

    private struct Timing {
        var longPress: TimeInterval = 0.35
        var doubleTap: TimeInterval = 0.35
        var repeatDelay: TimeInterval = 0.4
        var repeatInterval: TimeInterval = 0.06
        var repeatMax: TimeInterval = 30
    }

    /// Espaço arrastado (modo cursor), as mesmas contas do teclado clássico.
    private struct CursorConfig {
        var start: CGFloat = 14
        var step: CGFloat = 9
        var startV: CGFloat = 20
        var lineStep: CGFloat = 26
        var slow: CGFloat = 0.25
        var fast: CGFloat = 1.6
        var maxGain: CGFloat = 3
        var tick: TimeInterval = 0.025
    }

    /// O que fazer no espaço, deixado pronto pelo JS para o texto de agora.
    private struct SpacePlan {
        let id: Int
        /// Caracteres antes do cursor que saem (a palavra corrigida) e o que entra no lugar.
        let count: Int
        let text: String
        let shiftAfter: Shift
    }

    @objc var config: NSDictionary? {
        didSet { applyConfig() }
    }

    private var lang = ""
    private var layers: [String: [[Key]]] = [:]
    private var accents: [String: [String]] = [:]
    private var icons: [String: KeyconIcon] = [:]
    private var style = Style()
    private var timing = Timing()
    private var cursorConfig = CursorConfig()
    private var feedbackLevel = 0
    private var feedbackSound = false
    private var snap: Set<String> = [".", ",", "!", "?", ";", ":"]
    private var sampleEvery = 8

    // MARK: - Estado

    private var mode = "alpha"
    private var shift: Shift = .off
    private var lastShiftTap: CFTimeInterval = 0
    private var trackpad = false
    /// Palavra antes do cursor (a "tecla invisível" usa as letras dela).
    private var word = ""

    // Conversa com o JS. A numeração é da extensão, não da vista: o painel de emojis troca a
    // vista das teclas por outra, e o JS continua contando de onde parou
    private static var seq = 0
    /// Último evento que o JS já tratou.
    private static var ackSeq = 0
    /// Último evento que só o JS faz (as teclas seguintes esperam por ele).
    private static var lastDelegatedSeq = 0
    /// O JS já mandou o estado do campo atual (antes disso, tudo vai para ele).
    private var hintReady = false
    /// ⌫ pode apagar direto (não há correção para desfazer).
    private var deleteFast = false
    private var spacePlan: SpacePlan?
    /// Dedos fora das teclas (barra de sugestões, menu): as teclas esperam o JS.
    private var outsideTouches = 0
    private var keySamples = 0

    // MARK: - Desenho

    private var cells: [String: [KeyCell]] = [:]
    private var rects: [String: [(rect: CGRect, key: Key)]] = [:]
    private var pressPool: [PressView] = []
    private var bubblePool: [BubbleView] = []
    private let accentPopup = AccentPopupView()

    // MARK: - Toques

    private final class AccentSession {
        let options: [String]
        var index = 0
        let x0: CGFloat
        let optionWidth: CGFloat
        init(options: [String], x0: CGFloat, optionWidth: CGFloat) {
            self.options = options
            self.x0 = x0
            self.optionWidth = optionWidth
        }
    }

    private final class CursorSession {
        let startX: CGFloat
        let startY: CGFloat
        var active = false
        var lastX: CGFloat
        var lastY: CGFloat
        var lastAt: CFTimeInterval = 0
        init(_ p: CGPoint) {
            startX = p.x
            startY = p.y
            lastX = p.x
            lastY = p.y
        }
    }

    private final class ActiveTouch {
        let key: Key
        let rect: CGRect
        var done = false
        var timer: DispatchWorkItem?
        var accent: AccentSession?
        var cursor: CursorSession?
        var press: PressView?
        var bubble: BubbleView?
        init(key: Key, rect: CGRect) {
            self.key = key
            self.rect = rect
        }
    }

    private var touchesMap: [ObjectIdentifier: ActiveTouch] = [:]
    /// Os dedos na ordem em que encostaram (a tecla anterior confirma antes da nova).
    private var touchOrder: [ObjectIdentifier] = []
    private var deleteTimer: Timer?
    private var deleteDelay: DispatchWorkItem?

    // MARK: - Ciclo de vida

    override init(frame: CGRect) {
        super.init(frame: frame)
        _ = Self.noReactTouches
        isMultipleTouchEnabled = true
        clipsToBounds = false
        backgroundColor = .clear
        accentPopup.isHidden = true
        addSubview(accentPopup)
        addGestureRecognizer(KeyTouchRecognizer(owner: self))
        KeyconKeysView.current = self
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) não é usado")
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window != nil {
            KeyconKeysView.current = self
            // Vista nova (teclado abriu, voltou dos emojis): as teclas esperam o estado do JS
            hintReady = false
            emit(["t": "sync"], delegated: true)
        } else {
            cancelAll()
        }
    }

    /**
     * Os toques nas teclas novas são só do iPhone: sem isto o React Native também mandaria
     * cada um ao JS (trabalho à toa na mesma fila do corretor). O RCTTouchHandler pula o
     * toque quando a vista responde "sem dono" em reactTagAtPoint:.
     */
    private static let noReactTouches: Void = {
        let block: @convention(block) (AnyObject, CGPoint) -> AnyObject? = { _, _ in nil }
        class_addMethod(KeyconKeysView.self, NSSelectorFromString("reactTagAtPoint:"),
                        imp_implementationWithBlock(unsafeBitCast(block, to: AnyObject.self)), "@@:{CGPoint=dd}")
    }()

    // MARK: - Config

    private static func color(_ any: Any?) -> UIColor? {
        guard var s = (any as? String)?.trimmingCharacters(in: .whitespaces) else { return nil }
        if s.hasPrefix("#") {
            s.removeFirst()
            if s.count == 3 || s.count == 4 { s = s.map { "\($0)\($0)" }.joined() }
            guard s.count == 6 || s.count == 8, let v = UInt64(s, radix: 16) else { return nil }
            let hasAlpha = s.count == 8
            let r = CGFloat((v >> (hasAlpha ? 24 : 16)) & 0xFF) / 255
            let g = CGFloat((v >> (hasAlpha ? 16 : 8)) & 0xFF) / 255
            let b = CGFloat((v >> (hasAlpha ? 8 : 0)) & 0xFF) / 255
            let a = hasAlpha ? CGFloat(v & 0xFF) / 255 : 1
            return UIColor(red: r, green: g, blue: b, alpha: a)
        }
        if s.hasPrefix("rgb"), let open = s.firstIndex(of: "("), let close = s.lastIndex(of: ")"), open < close {
            let parts = s[s.index(after: open)..<close].split(separator: ",")
                .map { Double($0.trimmingCharacters(in: .whitespaces)) ?? 0 }
            guard parts.count >= 3 else { return nil }
            return UIColor(red: CGFloat(parts[0] / 255), green: CGFloat(parts[1] / 255), blue: CGFloat(parts[2] / 255),
                           alpha: CGFloat(parts.count > 3 ? parts[3] : 1))
        }
        return nil
    }

    private static func number(_ any: Any?, _ fallback: CGFloat) -> CGFloat {
        (any as? NSNumber).map { CGFloat(truncating: $0) } ?? fallback
    }

    private func applyConfig() {
        guard let c = config else { return }
        lang = c["lang"] as? String ?? ""

        if let s = c["style"] as? NSDictionary {
            var st = Style()
            if let faces = s["faces"] as? NSDictionary {
                for case let (name as String, value as NSDictionary) in faces {
                    if let top = Self.color(value["top"]), let bottom = Self.color(value["bottom"]) {
                        var face = Face(top: top, bottom: bottom)
                        if let edgeTop = Self.color(value["edgeTop"]), let edgeBottom = Self.color(value["edgeBottom"]) {
                            face.edge = (edgeTop, edgeBottom)
                        }
                        st.faces[name] = face
                    }
                }
            }
            if let pressed = s["pressed"] as? NSDictionary {
                for case let (name as String, value) in pressed {
                    if let color = Self.color(value) { st.pressed[name] = color }
                }
            }
            st.text = Self.color(s["text"]) ?? st.text
            st.textSecondary = Self.color(s["textSecondary"]) ?? st.textSecondary
            st.onPrimary = Self.color(s["onPrimary"]) ?? st.onPrimary
            st.enterText = Self.color(s["enterText"]) ?? st.onPrimary
            st.primary = Self.color(s["primary"]) ?? st.primary
            st.popup = Self.color(s["popup"]) ?? st.popup
            st.keyRadius = Self.number(s["keyRadius"], st.keyRadius)
            st.popupRadius = Self.number(s["popupRadius"], st.popupRadius)
            st.optionRadius = Self.number(s["optionRadius"], st.optionRadius)
            st.rowGap = Self.number(s["rowGap"], st.rowGap)
            st.keyGap = Self.number(s["keyGap"], st.keyGap)
            st.padH = Self.number(s["padH"], st.padH)
            st.padTop = Self.number(s["padTop"], st.padTop)
            st.padBottom = Self.number(s["padBottom"], st.padBottom)
            st.fontScale = Self.number(s["fontScale"], st.fontScale)
            st.blankOpacity = Self.number(s["blankOpacity"], st.blankOpacity)
            style = st
        }

        icons = [:]
        if let list = c["icons"] as? NSDictionary {
            for case let (name as String, value) in list {
                if let icon = KeyconIcon(value) { icons[name] = icon }
            }
        }
        accents = c["accents"] as? [String: [String]] ?? [:]
        if let f = c["feedback"] as? NSDictionary {
            feedbackLevel = (f["level"] as? NSNumber)?.intValue ?? 0
            feedbackSound = (f["sound"] as? Bool) ?? false
        }
        if let t = c["timing"] as? NSDictionary {
            timing.longPress = Double(Self.number(t["longPressMs"], 350)) / 1000
            timing.doubleTap = Double(Self.number(t["doubleTapMs"], 350)) / 1000
            timing.repeatDelay = Double(Self.number(t["repeatDelayMs"], 400)) / 1000
            timing.repeatInterval = Double(Self.number(t["repeatIntervalMs"], 60)) / 1000
            timing.repeatMax = Double(Self.number(t["repeatMaxMs"], 30000)) / 1000
        }
        if let k = c["cursor"] as? NSDictionary {
            cursorConfig.start = Self.number(k["start"], cursorConfig.start)
            cursorConfig.step = Self.number(k["step"], cursorConfig.step)
            cursorConfig.startV = Self.number(k["startV"], cursorConfig.startV)
            cursorConfig.lineStep = Self.number(k["lineStep"], cursorConfig.lineStep)
            cursorConfig.slow = Self.number(k["slow"], cursorConfig.slow)
            cursorConfig.fast = Self.number(k["fast"], cursorConfig.fast)
            cursorConfig.maxGain = Self.number(k["maxGain"], cursorConfig.maxGain)
            cursorConfig.tick = Double(Self.number(k["tickMs"], 25)) / 1000
        }
        if let s = c["snap"] as? String { snap = Set(s.map { String($0) }) }
        sampleEvery = max(1, (c["sampleEvery"] as? NSNumber)?.intValue ?? 8)

        var parsed: [String: [[Key]]] = [:]
        if let list = c["layers"] as? NSDictionary {
            for case let (name as String, rows as [Any]) in list {
                parsed[name] = rows.map { row in ((row as? [NSDictionary]) ?? []).compactMap(Self.parseKey) }
            }
        }
        layers = parsed
        if layers[mode] == nil { mode = "alpha" }
        rebuildCells()
    }

    private static func parseKey(_ d: NSDictionary) -> Key? {
        guard let id = d["id"] as? String,
              let kind = Kind(rawValue: d["kind"] as? String ?? ""),
              let act = d["action"] as? NSDictionary,
              let t = act["t"] as? String else { return nil }
        let action: Action
        switch t {
        case "char": action = .char(act["v"] as? String ?? "")
        case "shift": action = .shift
        case "delete": action = .delete
        case "mode": action = .mode(act["to"] as? String ?? "alpha")
        case "space": action = .space
        case "emoji": action = .emoji
        case "enter": action = .enter
        default: action = .ignore
        }
        let letter = d["letter"] as? String
        return Key(
            id: id,
            label: d["label"] as? String ?? "",
            icon: d["icon"] as? String,
            kind: kind,
            flex: number(d["flex"], 1),
            action: action,
            letter: letter,
            letterKey: letter.flatMap { KeyconKeyLexicon.key($0).first }
        )
    }

    // MARK: - Teclas desenhadas

    /// A letra do sistema, como no teclado do iPhone.
    private func font(_ weight: UIFont.Weight, _ size: CGFloat) -> UIFont {
        .systemFont(ofSize: size, weight: weight)
    }

    /// Tamanho da letra na tecla: minúscula maior que maiúscula, como no iPhone.
    private func letterSize(_ text: String) -> CGFloat {
        round((text != text.uppercased() ? 25 : 23) * style.fontScale)
    }

    private func rebuildCells() {
        cells.values.forEach { $0.forEach { $0.removeFromSuperview() } }
        cells = [:]
        for (name, rows) in layers {
            var list: [KeyCell] = []
            for row in rows {
                for key in row {
                    let cell = KeyCell(key: key)
                    cell.isHidden = name != mode
                    insertSubview(cell, belowSubview: accentPopup)
                    list.append(cell)
                }
            }
            cells[name] = list
        }
        cells.values.forEach { $0.forEach(paint) }
        setNeedsLayout()
    }

    /// Letra como aparece agora (maiúscula com o shift, nas letras).
    private func display(_ key: Key) -> String {
        guard let letter = key.letter, mode == "alpha" else { return key.label }
        return shift != .off ? letter.uppercased() : letter
    }

    /// Os símbolos da própria Apple nas teclas que o teclado do iPhone também tem.
    /// O rosto dos emojis não está aqui: o cheio é o nosso (Icon.tsx); o da Apple é só contorno.
    private static let symbols = ["shift": "shift", "shiftOn": "shift.fill", "capsLock": "capslock.fill", "apagar": "delete.left",
                                  "enter": "return"]

    private func icon(_ name: String, color: UIColor) -> CALayer? {
        let name = name == "shift" && shift == .once ? "shiftOn" : name
        let points = round(20 * style.fontScale)
        guard let symbol = Self.symbols[name],
              let image = UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: points, weight: .regular))?
                .withTintColor(color, renderingMode: .alwaysOriginal) else {
            return icons[name]?.layer(size: round(22 * style.fontScale), color: color)
        }
        // Desenhado já na cor: uma camada só com a imagem do símbolo
        let drawn = UIGraphicsImageRenderer(size: image.size).image { _ in image.draw(at: .zero) }
        let layer = CALayer()
        layer.frame = CGRect(origin: .zero, size: image.size)
        layer.contents = drawn.cgImage
        layer.contentsScale = drawn.scale
        return layer
    }

    private func iconName(_ key: Key) -> String? {
        if key.isShift { return shift == .lock ? "capsLock" : "shift" }
        return key.icon
    }

    /// Cores, letra e ícone de uma tecla (muda com o shift e o modo cursor).
    private func paint(_ cell: KeyCell) {
        let key = cell.key
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }

        let kind = key.kind == .enter ? "enter" : key.kind == .fn ? "func" : "char"
        let active = key.isShift && shift != .off
        if let face = style.faces[active ? "\(kind).active" : kind] ?? style.faces[kind] {
            cell.gradient.colors = [face.top.cgColor, face.bottom.cgColor]
            cell.setEdge(face.edge.map { [$0.top.cgColor, $0.bottom.cgColor] }, radius: style.keyRadius)
        }
        cell.alpha = trackpad ? style.blankOpacity : 1

        let scale = style.fontScale
        if key.kind == .space {
            cell.setIcon(nil, key: nil)
            let globeSize = round(17 * scale)
            if cell.globeKey != "\(globeSize)" {
                cell.setGlobe(key.label.isEmpty ? nil : icons["globo"]?.layer(size: globeSize, color: style.textSecondary, strokeWidth: 1.6),
                              key: "\(globeSize)")
            }
            cell.label.text = key.label
            cell.label.font = font(.regular, round(14 * scale))
            cell.label.textColor = style.textSecondary
        } else if let name = iconName(key) {
            let color = key.kind == .enter ? style.enterText : style.text
            let iconKey = "\(name)-\(key.isShift ? shift.rawValue : "")-\(scale)-\(color.hash)"
            if cell.iconKey != iconKey { cell.setIcon(icon(name, color: color), key: iconKey) }
            cell.label.text = nil
        } else {
            cell.setIcon(nil, key: nil)
            cell.label.text = display(key)
            cell.label.font = key.kind == .fn ? font(.regular, round(18 * scale)) : font(.regular, letterSize(display(key)))
            cell.label.textColor = style.text
        }
        cell.label.isHidden = trackpad
        cell.iconLayer?.isHidden = trackpad
        cell.globeLayer?.isHidden = trackpad
        cell.setNeedsLayout()
    }

    private static let sideInset: CGFloat = 8

    override func layoutSubviews() {
        super.layoutSubviews()
        let b = bounds
        guard b.width > 0, b.height > 0 else { return }
        for (name, rows) in layers {
            let n = CGFloat(max(1, rows.count))
            let rowH = (b.height - style.padTop - style.padBottom - style.rowGap * (n - 1)) / n
            let rowW = b.width - style.padH * 2
            var out: [(rect: CGRect, key: Key)] = []
            // A grade do teclado do iPhone: 10 colunas iguais; cada tecla ocupa `flex` colunas
            let pitch = (rowW + style.keyGap) / 10
            for (i, row) in rows.enumerated() {
                let y = style.padTop + CGFloat(i) * (rowH + style.rowGap)
                // Fileira mais curta: centralizada na mesma grade
                let total = row.reduce(0) { $0 + $1.flex }
                var x = style.padH + (10 - total) / 2 * pitch
                for (n, key) in row.enumerated() {
                    var rect = CGRect(x: x, y: y, width: key.flex * pitch - style.keyGap, height: rowH)
                    // Shift e apagar: mais estreitas e afastadas das letras, como no iPhone
                    if i == 2 && key.kind == .fn {
                        rect.size.width -= Self.sideInset
                        if n > 0 { rect.origin.x += Self.sideInset }
                    }
                    out.append((rect, key))
                    x += key.flex * pitch
                }
            }
            rects[name] = out
            if let list = cells[name] {
                for (cell, r) in zip(list, out) where cell.frame != r.rect {
                    cell.frame = r.rect
                }
            }
        }
    }

    private func setShift(_ s: Shift) {
        guard s != shift else { return }
        shift = s
        // Só as letras e o shift mudam
        cells["alpha"]?.forEach { if $0.key.letter != nil || $0.key.isShift { paint($0) } }
    }

    private func setMode(_ m: String) {
        guard m != mode, layers[m] != nil else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        cells[mode]?.forEach { $0.isHidden = true }
        mode = m
        cells[mode]?.forEach {
            $0.isHidden = false
            if $0.key.letter != nil || $0.key.isShift { paint($0) }
        }
        CATransaction.commit()
    }

    /// Tema escuro: as letras são claras.
    var isDark: Bool {
        var white: CGFloat = 0
        style.text.getWhite(&white, alpha: nil)
        return white > 0.5
    }

    private func setTrackpad(_ on: Bool) {
        guard on != trackpad else { return }
        trackpad = on
        cells[mode]?.forEach(paint)
    }

    // MARK: - Balão e tecla apertada

    /// Quanto cabe acima da tecla: o iPhone corta tudo que passa do alto do teclado. Com o
    /// menu recolhido, em cima da primeira fileira só há a linha das sugestões.
    private func spaceAbove(_ key: CGRect) -> CGFloat {
        guard let window = window else { return key.minY }
        let top = KeyboardViewController.shared?.view.convert(CGPoint.zero, to: window).y ?? 0
        return max(0, convert(CGPoint(x: 0, y: key.minY), to: window).y - top - 1)
    }

    private func showPressed(_ a: ActiveTouch) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        let key = a.key
        let scale = style.fontScale
        let kind = key.kind == .enter ? "enter" : key.kind == .fn ? "func" : "char"

        let press = pressPool.popLast() ?? PressView()
        press.frame = a.rect
        press.backgroundColor = style.pressed[key.kind == .space ? "space" : kind] ?? style.popup
        press.layer.cornerRadius = style.keyRadius
        if let name = iconName(key), let icon = icon(name, color: key.kind == .enter ? style.enterText : style.text) {
            press.setIcon(icon)
            press.label.text = nil
        } else {
            press.setIcon(nil)
            press.label.text = display(key)
            press.label.font = font(.regular, key.kind == .char ? letterSize(display(key)) : round(18 * scale))
            press.label.textColor = key.kind == .space ? style.textSecondary : style.text
        }
        press.isHidden = false
        insertSubview(press, belowSubview: accentPopup)
        a.press = press

        // Balão com a letra em cima da tecla (só nas de caractere)
        guard key.kind == .char else { return }
        let bubble = bubblePool.popLast() ?? BubbleView()
        let above = spaceAbove(a.rect)
        bubble.show(text: display(key), over: a.rect, in: bounds.width, above: above, radius: style.keyRadius,
                    color: style.popup, textColor: style.text,
                    font: font(.regular, round(min(34 * scale, BubbleView.labelHeight(a.rect.height, above: above) * 0.66))))
        bubble.isHidden = false
        insertSubview(bubble, belowSubview: accentPopup)
        a.bubble = bubble
    }

    private func hidePressed(_ a: ActiveTouch) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        if let press = a.press {
            press.isHidden = true
            pressPool.append(press)
        }
        if let bubble = a.bubble {
            bubble.isHidden = true
            bubblePool.append(bubble)
        }
        CATransaction.commit()
        a.press = nil
        a.bubble = nil
    }

    // MARK: - Toques

    /*
     * Os toques chegam pelo KeyTouchRecognizer, como no teclado clássico (o React Native também
     * recebe por um reconhecedor de gestos). O que vai direto para a vista o iPhone segura
     * enquanto confere se é um gesto do sistema (ir para a tela inicial, trocar de app): a
     * letra, que entra quando o dedo solta, chegava atrasada e a digitação ficava "dura".
     * A vista só fica com os toques (não passam para as vistas de trás).
     */
    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {}
    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {}
    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {}
    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {}

    fileprivate func keyTouchesBegan(_ touches: Set<UITouch>) {
        for t in touches.sorted(by: { $0.timestamp < $1.timestamp }) { touchDown(t) }
    }

    fileprivate func keyTouchesMoved(_ touches: Set<UITouch>) {
        for t in touches { touchMoved(t) }
    }

    fileprivate func keyTouchesEnded(_ touches: Set<UITouch>) {
        for t in touches.sorted(by: { $0.timestamp < $1.timestamp }) { touchUp(t) }
    }

    /// O sistema tomou o toque (gesto de ir para a tela inicial): a tecla dele não entra.
    fileprivate func keyTouchesCancelled(_ touches: Set<UITouch>) {
        for t in touches {
            let id = ObjectIdentifier(t)
            guard let a = touchesMap[id] else { continue }
            touchesMap[id] = nil
            touchOrder.removeAll { $0 == id }
            a.timer?.cancel()
            a.timer = nil
            hidePressed(a)
            if a.accent != nil {
                a.accent = nil
                accentPopup.hide()
            }
            if let c = a.cursor, c.active {
                setTrackpad(false)
                endCursor()
            }
            if case .delete = a.key.action { stopDelete() }
        }
    }

    private func distance(_ r: CGRect, _ p: CGPoint) -> CGFloat {
        let dx = p.x < r.minX ? r.minX - p.x : p.x > r.maxX ? p.x - r.maxX : 0
        let dy = p.y < r.minY ? r.minY - p.y : p.y > r.maxY ? p.y - r.maxY : 0
        return dx * dx + dy * dy
    }

    /**
     * Qual tecla o dedo quis apertar: a mais perto, e entre letras vizinhas a "tecla
     * invisível" (a mesma conta de src/keyboard/typing/keyResolver.ts).
     */
    private func resolve(_ p: CGPoint) -> (rect: CGRect, key: Key)? {
        guard let list = rects[mode], !list.isEmpty else { return nil }
        var geometric = 0
        var best = CGFloat.infinity
        for (i, r) in list.enumerated() {
            let d = distance(r.rect, p)
            if d < best {
                best = d
                geometric = i
                if d == 0 { break }
            }
        }
        guard list[geometric].key.letterKey != nil else { return list[geometric] }

        let prefix = mode == "alpha" ? word : ""
        let weight: CGFloat = prefix.isEmpty ? 0.15 : 0.3
        let lexicon = KeyconKeyLexicon.current.flatMap { $0.lang == lang ? $0 : nil }
        let prefixKey = KeyconKeyLexicon.key(prefix)
        var chosen = geometric
        var bestScore = -CGFloat.infinity
        for (i, r) in list.enumerated() {
            guard let letter = r.key.letterKey else { continue }
            let nx = (p.x - r.rect.midX) / (r.rect.width * 0.5)
            let ny = (p.y - r.rect.midY) / (r.rect.height * 0.5)
            if abs(nx) > 3 || abs(ny) > 3 { continue }
            let touchScore = -(nx * nx + ny * ny) / 2
            var languageScore: CGFloat = 0
            if let lex = lexicon, let lp = lex.logProb(prefix: prefixKey, letter: letter) {
                languageScore = CGFloat(max(-6, lp)) * weight
            }
            let score = touchScore + languageScore
            if score > bestScore {
                bestScore = score
                chosen = i
            }
        }
        return list[chosen]
    }

    private var controller: KeyboardViewController? { KeyboardViewController.shared }

    private func tapFeedback(_ key: Key) {
        guard feedbackLevel > 0 || feedbackSound else { return }
        let sound: String
        switch key.action {
        case .delete: sound = "delete"
        case .space: sound = "space"
        case .enter: sound = "enter"
        default: sound = "key"
        }
        controller?.keyFeedback(max(feedbackLevel, 0), feedbackSound ? sound : "")
    }

    private func touchDown(_ t: UITouch) {
        // Digitação rápida: o dedo anterior ainda está na tela → a tecla dele confirma já
        for id in touchOrder {
            if let a = touchesMap[id] { finish(a, at: t.timestamp) }
        }
        // Com o espaço segurado (cursor andando), outro dedo não digita
        guard !trackpad else { return }
        let p = t.location(in: self)
        guard let hit = resolve(p) else { return }
        let a = ActiveTouch(key: hit.key, rect: hit.rect)
        let id = ObjectIdentifier(t)
        touchesMap[id] = a
        touchOrder.append(id)
        showPressed(a)
        tapFeedback(hit.key)

        switch hit.key.action {
        case .shift:
            a.done = true
            onShift()
        case .delete:
            a.done = true
            startDelete(a)
        case .space:
            // Como no teclado da Apple: SEGURAR vira trackpad. Escorregar o dedo num toque
            // rápido continua sendo um espaço (antes virava cursor e o espaço sumia)
            a.cursor = CursorSession(p)
            controller?.prepareCursorHaptic()
            let work = DispatchWorkItem { [weak self, weak a] in
                guard let self = self, let a = a, !a.done, let c = a.cursor else { return }
                self.startCursor(a, c)
            }
            a.timer = work
            DispatchQueue.main.asyncAfter(deadline: .now() + Self.spaceHold, execute: work)
        default:
            if let letter = hit.key.letter, mode == "alpha", let options = accents[letter], !options.isEmpty {
                let work = DispatchWorkItem { [weak self, weak a] in
                    guard let self = self, let a = a, !a.done else { return }
                    self.openAccents(a, letter: letter, options: options)
                }
                a.timer = work
                DispatchQueue.main.asyncAfter(deadline: .now() + timing.longPress, execute: work)
            }
        }
    }

    /// Segurou a letra: os acentos abrem acima dela. Arrastar escolhe; soltar digita.
    private func openAccents(_ a: ActiveTouch, letter: String, options: [String]) {
        a.timer = nil
        a.done = true
        hidePressed(a)
        let upper = shift != .off
        let all = ([letter] + options).map { upper ? $0.uppercased() : $0 }
        let optionWidth = max(a.rect.width, 30)
        let total = optionWidth * CGFloat(all.count)
        var x0 = a.rect.minX
        // 6 = a borda do balão (4) e uma folga: na ponta direita o canto dele ficava cortado
        x0 = max(6, min(x0, bounds.width - 6 - total))
        let session = AccentSession(options: all, x0: x0, optionWidth: optionWidth)
        a.accent = session
        accentPopup.show(
            options: all,
            frame: accentFrame(a.rect, x: x0, width: optionWidth),
            style: AccentPopupView.Look(
                background: style.popup, text: style.text, activeBackground: style.primary, activeText: style.onPrimary,
                radius: style.popupRadius, optionRadius: style.optionRadius,
                font: font(.regular, 22), activeFont: font(.medium, 22)
            )
        )
        bringSubviewToFront(accentPopup)
    }

    /// Onde ficam os acentos: acima da tecla; faltando espaço, mais baixos e encostando nela,
    /// sempre inteiros dentro do teclado (4 pontos de borda em cima e embaixo).
    private func accentFrame(_ key: CGRect, x: CGFloat, width: CGFloat) -> CGRect {
        let wanted = CGRect(x: x, y: key.minY - key.height - 10, width: width, height: key.height + 4)
        let top = key.minY - spaceAbove(key) + 4
        guard wanted.minY < top else { return wanted }
        let bottom = max(wanted.maxY, top + 34)
        return CGRect(x: x, y: top, width: width, height: bottom - top)
    }

    private func touchMoved(_ t: UITouch) {
        guard let a = touchesMap[ObjectIdentifier(t)] else { return }
        let p = t.location(in: self)
        if let c = a.cursor {
            moveCursor(a, c, p)
            return
        }
        guard let session = a.accent else { return }
        let index = max(0, min(session.options.count - 1, Int(floor((p.x - session.x0) / session.optionWidth))))
        if index != session.index {
            session.index = index
            accentPopup.select(index)
        }
    }

    /// Quanto segurar o espaço até virar trackpad.
    private static let spaceHold: TimeInterval = 0.32

    /// Espaço segurado: uma vibração firme, as teclas ficam vazias e o dedo passa a levar o cursor.
    private func startCursor(_ a: ActiveTouch, _ c: CursorSession) {
        a.timer = nil
        c.active = true
        a.done = true  // soltar não digita o espaço
        c.lastAt = CACurrentMediaTime()
        controller?.hapticCursorMode()
        controller?.beginCursorDrag()
        hidePressed(a)
        setTrackpad(true)
        word = ""
        emit(["t": "cursor", "phase": "start"], delegated: true)
    }

    /// O dedo leva o cursor como num trackpad (a velocidade do teclado clássico).
    private func moveCursor(_ a: ActiveTouch, _ c: CursorSession, _ p: CGPoint) {
        guard let vc = controller else { return }
        let now = CACurrentMediaTime()
        guard c.active else {
            // Ainda não segurou o bastante: o cursor parte de onde o dedo estiver
            c.lastX = p.x
            c.lastY = p.y
            return
        }
        let mx = p.x - c.lastX
        let my = p.y - c.lastY
        let speed = hypot(mx, my) / CGFloat(max(8, (now - c.lastAt) * 1000))
        let ramp = min(1, max(0, (speed - cursorConfig.slow) / (cursorConfig.fast - cursorConfig.slow)))
        let gain = 1 + (cursorConfig.maxGain - 1) * ramp
        c.lastX = p.x
        c.lastY = p.y
        c.lastAt = now
        // O mesmo ganho nos dois sentidos: a diagonal do dedo é a diagonal do cursor
        vc.dragCursor(dx: mx * gain, dy: my * gain)
    }

    /// Soltou o espaço: as letras voltam quando o cursor já está no lugar.
    private func endCursor() {
        let finish = { [weak self] in
            self?.setTrackpad(false)
            self?.emit(["t": "cursor", "phase": "end"], delegated: true)
        }
        if let vc = controller { vc.endCursorDrag(finish) } else { finish() }
    }

    private func touchUp(_ t: UITouch) {
        let id = ObjectIdentifier(t)
        guard let a = touchesMap[id] else { return }
        touchesMap[id] = nil
        touchOrder.removeAll { $0 == id }
        hidePressed(a)
        if let c = a.cursor, c.active {
            endCursor()
        }
        if case .delete = a.key.action { stopDelete() }
        finish(a, at: t.timestamp)
    }

    /// Confirma a tecla de um toque que ainda não agiu (soltou o dedo ou outro dedo encostou).
    /// `timestamp`: quando isso aconteceu (o tempo da tecla conta daqui, como no clássico).
    private func finish(_ a: ActiveTouch, at timestamp: TimeInterval) {
        a.timer?.cancel()
        a.timer = nil
        if let session = a.accent {
            a.accent = nil
            accentPopup.hide()
            typeChar(session.options[session.index], timestamp: timestamp)
            return
        }
        // O espaço confirmado por outro dedo não vira mais modo cursor
        if let c = a.cursor, !c.active { a.cursor = nil }
        guard !a.done else { return }
        a.done = true
        run(a, at: timestamp)
    }

    private func cancelAll() {
        for a in touchesMap.values {
            a.timer?.cancel()
            hidePressed(a)
            if let c = a.cursor, c.active { endCursor() }
        }
        touchesMap = [:]
        touchOrder = []
        accentPopup.hide()
        stopDelete()
        setTrackpad(false)
    }

    // MARK: - Ações

    private func run(_ a: ActiveTouch, at timestamp: TimeInterval) {
        switch a.key.action {
        case .char(let v):
            // Maiúscula ou não pelo shift DE AGORA (quem digita rápido toca antes de redesenhar)
            typeChar(a.key.letter.map { shift != .off ? $0.uppercased() : $0 } ?? v, timestamp: timestamp)
        case .space:
            typeSpace(timestamp: timestamp)
        case .enter:
            emit(["t": "enter", "ts": timestamp * 1000], delegated: true)
            word = ""
            // Enter nos símbolos volta para as letras (como no clássico)
            if mode == "symbols" { setMode("alpha") }
        case .mode(let to):
            setMode(to)
            emit(["t": "mode", "to": to], delegated: false)
        case .emoji:
            emit(["t": "emoji"], delegated: true)
        case .shift, .delete, .ignore:
            break
        }
    }

    /// Nada do JS pendente: a tecla pode entrar direto no campo.
    private var canApply: Bool {
        hintReady && outsideTouches == 0 && Self.lastDelegatedSeq <= Self.ackSeq && controller != nil
    }

    /// Tempo do dedo até a letra no campo, de vez em quando (Configurações › Desempenho do teclado).
    private func sample(_ timestamp: TimeInterval) -> Double? {
        keySamples += 1
        guard keySamples % sampleEvery == 0 else { return nil }
        return (ProcessInfo.processInfo.systemUptime - timestamp) * 1000
    }

    private static let wordChar = CharacterSet.letters

    private func typeChar(_ v: String, timestamp: TimeInterval) {
        let apply = canApply && !snap.contains(v)
        var body: [String: Any] = ["t": "char", "v": v, "applied": apply, "ts": timestamp * 1000]
        if apply, let vc = controller {
            vc.insert(v)
            if let ms = sample(timestamp) { body["ms"] = ms }
        }
        emit(body, delegated: !apply)
        if v.unicodeScalars.allSatisfy({ Self.wordChar.contains($0) }) { word += v } else { word = "" }
        if shift == .once { setShift(.off) }
        // Nos números e símbolos o teclado continua neles; o apóstrofo volta para as letras
        if v == "'" && mode != "alpha" { setMode("alpha") }
    }

    private func typeSpace(timestamp: TimeInterval) {
        if let plan = spacePlan, canApply, let vc = controller {
            if plan.count > 0 { vc.replaceTextBeforeCursor(plan.count, plan.text) } else { vc.insert(plan.text) }
            var body: [String: Any] = ["t": "space", "applied": true, "id": plan.id, "ts": timestamp * 1000]
            if let ms = sample(timestamp) { body["ms"] = ms }
            emit(body, delegated: false)
            // Depois de uma correção, o ⌫ é do JS (oferece a palavra digitada de volta)
            deleteFast = plan.count == 0
            if shift != .lock { setShift(plan.shiftAfter) }
        } else {
            emit(["t": "space", "applied": false, "ts": timestamp * 1000], delegated: true)
        }
        word = ""
        if mode != "alpha" { setMode("alpha") }
    }

    private func deleteOnce() {
        if canApply && deleteFast, let vc = controller {
            vc.deleteBackward()
            emit(["t": "delete", "applied": true], delegated: false)
        } else {
            emit(["t": "delete", "applied": false], delegated: true)
        }
        if !word.isEmpty { word.removeLast() }
    }

    private func onShift() {
        let now = CACurrentMediaTime()
        if shift == .lock {
            setShift(.off)
            lastShiftTap = 0
        } else if now - lastShiftTap < timing.doubleTap {
            // Dois toques rápidos: trava as maiúsculas
            setShift(.lock)
            lastShiftTap = 0
        } else {
            setShift(shift == .off ? .once : .off)
            lastShiftTap = now
        }
        emit(["t": "shift", "state": shift.rawValue], delegated: false)
    }

    /// ⌫ segurado: apaga um, espera e repete (para com o campo vazio ou ao soltar).
    private func startDelete(_ a: ActiveTouch) {
        stopDelete()
        deleteOnce()
        let started = CACurrentMediaTime()
        let work = DispatchWorkItem { [weak self] in
            guard let self = self else { return }
            let timer = Timer(timeInterval: self.timing.repeatInterval, repeats: true) { [weak self] _ in
                guard let self = self else { return }
                let empty = self.controller.map { !$0.textDocumentProxy.hasText } ?? true
                if empty || CACurrentMediaTime() - started > self.timing.repeatDelay + self.timing.repeatMax {
                    self.stopDelete()
                    return
                }
                self.deleteOnce()
            }
            RunLoop.main.add(timer, forMode: .common)
            self.deleteTimer = timer
        }
        deleteDelay = work
        DispatchQueue.main.asyncAfter(deadline: .now() + timing.repeatDelay, execute: work)
    }

    private func stopDelete() {
        deleteDelay?.cancel()
        deleteDelay = nil
        deleteTimer?.invalidate()
        deleteTimer = nil
    }

    // MARK: - Conversa com o JS

    private func emit(_ body: [String: Any], delegated: Bool) {
        Self.seq += 1
        var event = body
        event["seq"] = Self.seq
        if delegated { Self.lastDelegatedSeq = Self.seq }
        // Qualquer evento muda o texto ou o estado: o espaço pronto não vale mais
        spacePlan = nil
        KeyboardBridge.emit("onNativeKey", body: event)
    }

    /// Estado do JS depois de tratar os eventos até `seq` (KeyboardBridge.setNativeKeysState).
    func applyHint(_ hint: NSDictionary) {
        let hintSeq = (hint["seq"] as? NSNumber)?.intValue ?? 0
        if hintSeq > Self.ackSeq { Self.ackSeq = hintSeq }
        // O JS ainda não viu tudo o que o teclado mandou: espera a próxima resposta
        guard hintSeq == Self.seq else { return }
        hintReady = true
        if let s = hint["shift"] as? String, let value = Shift(rawValue: s) { setShift(value) }
        if let m = hint["mode"] as? String { setMode(m) }
        word = hint["word"] as? String ?? ""
        deleteFast = (hint["deleteFast"] as? Bool) ?? false
        if let plan = hint["space"] as? NSDictionary,
           let id = (plan["id"] as? NSNumber)?.intValue,
           let count = (plan["count"] as? NSNumber)?.intValue,
           let text = plan["text"] as? String {
            let after = Shift(rawValue: plan["shiftAfter"] as? String ?? "") ?? .off
            spacePlan = SpacePlan(id: id, count: count, text: text, shiftAfter: after)
        } else {
            spacePlan = nil
        }
    }

    /// O teclado abriu (campo novo): tudo espera o JS reler o campo (ele responde com o estado).
    func keyboardWillAppear() {
        cancelAll()
        hintReady = false
        spacePlan = nil
        outsideTouches = 0
        word = ""
    }

    func keyboardWillDisappear() {
        cancelAll()
    }

    /// Dedo fora das teclas (barra de sugestões, menu): as teclas esperam o JS tratar o toque.
    func outsideTouchBegan() {
        outsideTouches += 1
        spacePlan = nil
    }

    func outsideTouchEnded() {
        outsideTouches = max(0, outsideTouches - 1)
        guard outsideTouches == 0 else { return }
        // Na próxima volta da fila: o toque já foi para o JS antes deste aviso
        DispatchQueue.main.async { [weak self] in
            self?.emit(["t": "sync"], delegated: true)
        }
    }
}

// MARK: - Toques na hora

/**
 * Entrega os toques das teclas a KeyconKeysView no momento em que acontecem (ver o comentário
 * em "Toques"). Não toma o toque de ninguém: o React Native e os gestos do sistema continuam
 * recebendo, e nada espera por ele.
 */
private final class KeyTouchRecognizer: UIGestureRecognizer {
    private weak var owner: KeyconKeysView?
    private var down = Set<ObjectIdentifier>()

    init(owner: KeyconKeysView) {
        self.owner = owner
        super.init(target: nil, action: nil)
        cancelsTouchesInView = false
        delaysTouchesBegan = false
        delaysTouchesEnded = false
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        for t in touches { down.insert(ObjectIdentifier(t)) }
        owner?.keyTouchesBegan(touches)
        advance()
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        owner?.keyTouchesMoved(touches)
        advance()
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        for t in touches { down.remove(ObjectIdentifier(t)) }
        owner?.keyTouchesEnded(touches)
        if down.isEmpty { finish(.ended) } else { advance() }
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        for t in touches { down.remove(ObjectIdentifier(t)) }
        owner?.keyTouchesCancelled(touches)
        if down.isEmpty { finish(.cancelled) } else { advance() }
    }

    /// Gesto contínuo enquanto houver dedo nas teclas: assim continua recebendo os toques novos.
    private func advance() {
        switch state {
        case .possible: state = .began
        case .began, .changed: state = .changed
        default: break
        }
    }

    /// Último dedo saiu: encerra (o iPhone zera o reconhecedor para o próximo toque).
    private func finish(_ end: UIGestureRecognizer.State) {
        switch state {
        case .began, .changed: state = end
        case .possible: state = .failed
        default: break
        }
    }

    override func reset() {
        super.reset()
        down = []
    }

    override func canPrevent(_ preventedGestureRecognizer: UIGestureRecognizer) -> Bool { false }
    override func canBePrevented(by preventingGestureRecognizer: UIGestureRecognizer) -> Bool { false }
}

// MARK: - Vistas

/// Uma tecla: fundo em degradê, letra ou ícone (o espaço tem o globo e o idioma).
private final class KeyCell: UIView {
    let key: KeyconKeysView.Key
    let gradient = CAGradientLayer()
    /// A borda: um degradê por trás, que aparece só na beirada do fundo.
    private let edge = CAGradientLayer()
    private static let edgeWidth: CGFloat = 2 / 3
    let label = UILabel()
    private(set) var iconLayer: CALayer?
    private(set) var iconKey: String?
    private(set) var globeLayer: CALayer?
    private(set) var globeKey: String?

    init(key: KeyconKeysView.Key) {
        self.key = key
        super.init(frame: .zero)
        isUserInteractionEnabled = false
        gradient.startPoint = CGPoint(x: 0.5, y: 0)
        gradient.endPoint = CGPoint(x: 0.5, y: 1)
        // O degradê só fica dentro dos cantos arredondados com o corte ligado
        gradient.masksToBounds = true
        edge.masksToBounds = true
        edge.isHidden = true
        layer.addSublayer(edge)
        layer.addSublayer(gradient)
        label.textAlignment = .center
        label.lineBreakMode = .byTruncatingTail
        label.numberOfLines = 1
        addSubview(label)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) não é usado")
    }

    func setEdge(_ colors: [CGColor]?, radius: CGFloat) {
        edge.isHidden = colors == nil
        edge.colors = colors
        edge.cornerRadius = radius
        gradient.cornerRadius = colors == nil ? radius : radius - Self.edgeWidth
        setNeedsLayout()
    }

    func setIcon(_ layer: CALayer?, key: String?) {
        iconLayer?.removeFromSuperlayer()
        iconLayer = layer
        iconKey = key
        if let layer = layer { self.layer.addSublayer(layer) }
        setNeedsLayout()
    }

    func setGlobe(_ layer: CALayer?, key: String?) {
        globeLayer?.removeFromSuperlayer()
        globeLayer = layer
        globeKey = key
        if let layer = layer { self.layer.addSublayer(layer) }
        setNeedsLayout()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        let b = bounds
        edge.frame = b
        gradient.frame = edge.isHidden ? b : b.insetBy(dx: Self.edgeWidth, dy: Self.edgeWidth)
        if let globe = globeLayer {
            // Globo + nome do idioma, juntos no meio da tecla
            let gap: CGFloat = 6
            let iconW = globe.bounds.width
            let room = max(0, b.width - 12 - iconW - gap)
            let textW = min(ceil(label.sizeThatFits(CGSize(width: .greatestFiniteMagnitude, height: b.height)).width), room)
            let x0 = (b.width - iconW - gap - textW) / 2
            globe.frame.origin = CGPoint(x: x0, y: (b.height - globe.bounds.height) / 2)
            label.frame = CGRect(x: x0 + iconW + gap, y: 0, width: textW, height: b.height)
        } else {
            label.frame = b
        }
        if let icon = iconLayer {
            icon.frame.origin = CGPoint(x: (b.width - icon.bounds.width) / 2, y: (b.height - icon.bounds.height) / 2)
        }
        CATransaction.commit()
    }
}

/// A tecla apertada (cor lisa por cima da tecla).
private final class PressView: UIView {
    let label = UILabel()
    private var iconLayer: CALayer?

    init() {
        super.init(frame: .zero)
        isUserInteractionEnabled = false
        label.textAlignment = .center
        addSubview(label)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) não é usado")
    }

    func setIcon(_ layer: CALayer?) {
        iconLayer?.removeFromSuperlayer()
        iconLayer = layer
        if let layer = layer { self.layer.addSublayer(layer) }
        setNeedsLayout()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        label.frame = bounds
        if let icon = iconLayer {
            icon.frame.origin = CGPoint(x: (bounds.width - icon.bounds.width) / 2, y: (bounds.height - icon.bounds.height) / 2)
        }
        CATransaction.commit()
    }
}

/// O balão com a letra: sai da própria tecla e abre em cima, como no iPhone.
private final class BubbleView: UIView {
    private let label = UILabel()
    private let shape = CAShapeLayer()

    init() {
        super.init(frame: .zero)
        isUserInteractionEnabled = false
        shape.shadowColor = UIColor.black.cgColor
        shape.shadowOpacity = 0.28
        shape.shadowRadius = 4
        shape.shadowOffset = CGSize(width: 0, height: 1)
        layer.addSublayer(shape)
        label.textAlignment = .center
        addSubview(label)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) não é usado")
    }

    private static let neck: CGFloat = 12

    /// A parte de cima do balão, onde fica a letra: menor quando falta espaço acima da tecla.
    static func headHeight(_ key: CGFloat, above: CGFloat) -> CGFloat {
        min(key + 8, max(26, above - neckHeight(key, above: above)))
    }

    private static func neckHeight(_ key: CGFloat, above: CGFloat) -> CGFloat {
        above >= key + 8 + neck ? neck : 5
    }

    /// Onde a letra é centrada: no balão baixo ela desce um pouco sobre a tecla (que o balão
    /// cobre), para continuar grande.
    static func labelHeight(_ key: CGFloat, above: CGFloat) -> CGFloat {
        let head = headHeight(key, above: above)
        return head < key + 8 ? min(head + 14, key + 8) : head
    }

    /// `key`: a tecla (o balão cobre ela inteira). Nas pontas do teclado, ele abre só para dentro.
    /// `above`: o espaço que existe acima dela.
    func show(text: String, over key: CGRect, in width: CGFloat, above: CGFloat, radius: CGFloat, color: UIColor, textColor: UIColor, font: UIFont) {
        let flare: CGFloat = 12
        let headH = Self.headHeight(key.height, above: above)
        let neck = Self.neckHeight(key.height, above: above)
        let left = min(flare, max(0, key.minX - 1))
        let right = min(flare, max(0, width - 1 - key.maxX))
        frame = CGRect(x: key.minX - left, y: key.minY - neck - headH, width: key.width + left + right, height: headH + neck + key.height)
        let w = bounds.width
        let h = bounds.height
        let kx0 = left
        let kx1 = w - right
        let r: CGFloat = 12
        let top = headH - r
        let p = UIBezierPath()
        p.move(to: CGPoint(x: r, y: 0))
        p.addLine(to: CGPoint(x: w - r, y: 0))
        p.addArc(withCenter: CGPoint(x: w - r, y: r), radius: r, startAngle: -.pi / 2, endAngle: 0, clockwise: true)
        p.addLine(to: CGPoint(x: w, y: top))
        p.addCurve(to: CGPoint(x: kx1, y: headH + neck), controlPoint1: CGPoint(x: w, y: top + 12), controlPoint2: CGPoint(x: kx1, y: headH))
        p.addLine(to: CGPoint(x: kx1, y: h - radius))
        p.addArc(withCenter: CGPoint(x: kx1 - radius, y: h - radius), radius: radius, startAngle: 0, endAngle: .pi / 2, clockwise: true)
        p.addLine(to: CGPoint(x: kx0 + radius, y: h))
        p.addArc(withCenter: CGPoint(x: kx0 + radius, y: h - radius), radius: radius, startAngle: .pi / 2, endAngle: .pi, clockwise: true)
        p.addLine(to: CGPoint(x: kx0, y: headH + neck))
        p.addCurve(to: CGPoint(x: 0, y: top), controlPoint1: CGPoint(x: kx0, y: headH), controlPoint2: CGPoint(x: 0, y: top + 12))
        p.addLine(to: CGPoint(x: 0, y: r))
        p.addArc(withCenter: CGPoint(x: r, y: r), radius: r, startAngle: .pi, endAngle: .pi * 1.5, clockwise: true)
        p.close()
        shape.frame = bounds
        shape.path = p.cgPath
        shape.shadowPath = p.cgPath
        shape.fillColor = color.cgColor
        label.text = text
        label.font = font
        label.textColor = textColor
        label.frame = CGRect(x: 0, y: 0, width: w, height: Self.labelHeight(key.height, above: above))
    }
}

/// Os acentos acima da letra segurada; o escolhido fica em coral.
private final class AccentPopupView: UIView {
    struct Look {
        let background: UIColor
        let text: UIColor
        let activeBackground: UIColor
        let activeText: UIColor
        let radius: CGFloat
        let optionRadius: CGFloat
        let font: UIFont
        let activeFont: UIFont
    }

    private var options: [UILabel] = []
    private var look: Look?

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        layer.shadowColor = UIColor.black.cgColor
        layer.shadowOpacity = 0.3
        layer.shadowRadius = 8
        layer.shadowOffset = CGSize(width: 0, height: 3)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) não é usado")
    }

    /// `frame`: onde fica a primeira opção e o tamanho de cada uma.
    func show(options list: [String], frame: CGRect, style: Look) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        look = style
        options.forEach { $0.removeFromSuperview() }
        options = list.enumerated().map { i, text in
            let label = UILabel()
            label.text = text
            label.textAlignment = .center
            label.layer.cornerRadius = style.optionRadius
            label.layer.masksToBounds = true
            label.frame = CGRect(x: 4 + CGFloat(i) * frame.width, y: 4, width: frame.width, height: frame.height)
            addSubview(label)
            return label
        }
        self.frame = CGRect(x: frame.minX - 4, y: frame.minY - 4,
                            width: frame.width * CGFloat(list.count) + 8, height: frame.height + 8)
        backgroundColor = style.background
        layer.cornerRadius = style.radius
        layer.shadowPath = UIBezierPath(roundedRect: bounds, cornerRadius: style.radius).cgPath
        isHidden = false
        select(0)
    }

    func select(_ index: Int) {
        guard let look = look else { return }
        for (i, label) in options.enumerated() {
            let active = i == index
            label.backgroundColor = active ? look.activeBackground : .clear
            label.textColor = active ? look.activeText : look.text
            label.font = active ? look.activeFont : look.font
            label.shadowColor = active ? UIColor(red: 36 / 255, green: 40 / 255, blue: 51 / 255, alpha: 0.45) : nil
            label.shadowOffset = CGSize(width: 0, height: 1)
        }
    }

    func hide() {
        isHidden = true
    }
}
