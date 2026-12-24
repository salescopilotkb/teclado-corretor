import CoreText
import UIKit

/**
 * O que o teclado sabe do texto do campo, com o cursor (posições em UTF-16, como o iPhone conta:
 * um emoji vale 2).
 *
 * O iPhone só mostra ao teclado a frase do cursor e a anterior. Quem levava o cursor para cima
 * parava ali, como se a mensagem começasse naquele ponto. Aqui o texto inteiro vai sendo guardado
 * enquanto a pessoa digita; o que não foi digitado agora (rascunho antigo, texto colado) é lido
 * em volta do cursor quando ela segura o espaço (KeyboardViewController.beginCursorDrag).
 * Fica só na memória, enquanto o campo está aberto.
 */
struct FieldText {
    private(set) var text = NSMutableString()
    private(set) var pos = 0
    /// O começo (e o fim) guardado é mesmo o começo (e o fim) do campo.
    private(set) var topKnown = false
    private(set) var bottomKnown = false

    /// Mensagens gigantes: acima disto só fica o pedaço em volta do cursor.
    static let limit = 6000

    mutating func reset(before: String = "", after: String = "", whole: Bool = false) {
        text = NSMutableString(string: before + after)
        pos = (before as NSString).length
        topKnown = whole
        bottomKnown = whole
    }

    mutating func insert(_ s: String) {
        text.insert(s, at: pos)
        pos += (s as NSString).length
        if text.length > Self.limit { reset() }
    }

    mutating func deleteBackward() {
        guard pos > 0 else { return }
        let r = text.rangeOfComposedCharacterSequence(at: pos - 1)
        text.deleteCharacters(in: r)
        pos = r.location
    }

    mutating func moved(to p: Int) { pos = min(max(p, 0), text.length) }

    private func fits(_ p: Int, _ before: NSString, _ after: NSString) -> Bool {
        let b = NSRange(location: p - before.length, length: before.length)
        let a = NSRange(location: p, length: after.length)
        guard b.location >= 0, NSMaxRange(a) <= text.length else { return false }
        // Campo com texto e o iPhone sem mostrar nada em volta: só numa linha em branco
        if before.length == 0, after.length == 0, text.length > 0 {
            return (p == 0 || text.character(at: p - 1) == 10) && (p == text.length || text.character(at: p) == 10)
        }
        return text.compare(before as String, options: .literal, range: b) == .orderedSame
            && text.compare(after as String, options: .literal, range: a) == .orderedSame
    }

    /// Confere o guardado com o que o iPhone mostra agora (a pessoa pode ter tocado em outro
    /// ponto do texto). false = o texto mudou por fora: não serve mais.
    mutating func locate(before: String, after: String) -> Bool {
        let b = before as NSString, a = after as NSString
        if fits(pos, b, a) { return true }
        guard b.length + a.length > 0 else { return false }
        let whole = before + after
        var best: Int?
        var from = 0
        while from <= text.length {
            let r = text.range(of: whole, options: .literal, range: NSRange(location: from, length: text.length - from))
            guard r.location != NSNotFound else { break }
            let p = r.location + b.length
            if best == nil || abs(p - pos) < abs(best! - pos) { best = p }
            from = r.location + 1
        }
        guard let p = best else { return false }
        pos = p
        return true
    }

    // MARK: Ler o que falta, frase por frase

    /// Quanto andar para cair logo além do que se conhece (para cima ou para baixo).
    func stepBeyond(up: Bool) -> Int { up ? -(pos + 1) : text.length - pos + 1 }

    enum Seen { case wrong, maybe, sure }

    /**
     * O que o iPhone mostra agora combina com ter pulado uma letra além do conhecido?
     * Logo depois do pulo ele ainda mostra o texto antigo, ou um palpite pela metade: juntar
     * isso embaralharia a mensagem. `maybe`: não há letras para comparar (ponta de parágrafo).
     */
    func check(up: Bool, before: String, after: String) -> Seen {
        if up {
            let rest = String(after.dropFirst()) as NSString
            guard rest.length > 0 else { return .maybe }
            let n = min(rest.length, text.length)
            return n > 0 && rest.substring(to: n) == text.substring(to: n) ? .sure : .wrong
        }
        let rest = String(before.dropLast()) as NSString
        guard rest.length > 0 else { return .maybe }
        let n = min(rest.length, text.length)
        return n > 0 && rest.substring(from: rest.length - n) == text.substring(from: text.length - n) ? .sure : .wrong
    }

    /// O cursor andou para além do conhecido e o iPhone mostrou `before`/`after` ali.
    /// `moved` = false: não havia para onde andar, é mesmo a ponta do campo.
    mutating func extend(up: Bool, before: String, after: String, moved: Bool) {
        guard moved, text.length < Self.limit else {
            if up { topKnown = true } else { bottomKnown = true }
            return
        }
        if up {
            // before + a letra pulada + o que já se conhecia
            let skipped = after.isEmpty ? "\n" : String(after[after.startIndex])
            text.insert(before + skipped, at: 0)
            pos = (before as NSString).length
        } else {
            let skipped = before.isEmpty ? "\n" : String(before[before.index(before: before.endIndex)])
            text.append(skipped)
            pos = text.length
            text.append(after)
        }
    }
}

/**
 * O ponteiro que o dedo leva com o espaço segurado, livre em qualquer direção como um mouse.
 *
 * O iPhone não deixa um teclado mover o cursor por pontos da tela, só por letras. Então o texto
 * é montado aqui como na mensagem (mesma letra e mesmas quebras de linha), o dedo move um ponto
 * invisível sobre ele e o cursor vai para a letra mais perto desse ponto.
 */
struct CursorDrag {
    fileprivate struct Line {
        let start: Int
        /// Última posição em que o cursor para nesta linha.
        let end: Int
        let line: CTLine?
    }

    fileprivate private(set) var lines: [Line] = []
    private let string: NSString
    let width: CGFloat
    let lineHeight: CGFloat
    /// O ponteiro solto, em pontos do texto.
    private(set) var x: CGFloat = 0
    private(set) var y: CGFloat = 0
    /// A linha e a letra em que o cursor cai se a pessoa soltar agora.
    private(set) var row = 0
    private(set) var landing = 0

    init(text: NSString, pos: Int, width: CGFloat) {
        string = text
        self.width = width
        // A letra da caixa do WhatsApp, medida em gravação de tela (24/12/2026): 16 pontos, com
        // linhas de 25. Acompanha o tamanho que a pessoa escolheu nos Ajustes do iPhone.
        let font = UIFont.systemFont(ofSize: UIFont.preferredFont(forTextStyle: .body).pointSize * 16 / 17)
        lineHeight = font.pointSize * 25 / 16
        let setter = CTTypesetterCreateWithAttributedString(NSAttributedString(string: text as String, attributes: [
            .font: font,
            NSAttributedString.Key(kCTForegroundColorFromContextAttributeName as String): true,
        ]))
        var start = 0
        while start < text.length {
            let room = text.length - start
            var count = max(1, min(room, CTTypesetterSuggestLineBreak(setter, start, Double(width))))
            // Enter: a linha acaba nele
            let enter = text.range(of: "\n", options: .literal, range: NSRange(location: start, length: count))
            if enter.location != NSNotFound { count = enter.location + 1 - start }
            var end = start + count
            let last = text.character(at: end - 1)
            if last == 10 || (last == 32 && end < text.length) { end -= 1 }
            lines.append(Line(start: start, end: max(start, end), line: CTTypesetterCreateLine(setter, CFRange(location: start, length: count))))
            start += count
        }
        if text.length == 0 || text.character(at: text.length - 1) == 10 {
            lines.append(Line(start: text.length, end: text.length, line: nil))
        }
        row = lines.lastIndex { $0.start <= pos } ?? 0
        if let line = lines[row].line { x = CTLineGetOffsetForStringIndex(line, pos, nil) }
        y = (CGFloat(row) + 0.5) * lineHeight
        landing = pos
    }

    /// Onde fica, na linha, a letra em que o cursor vai cair.
    var landingX: CGFloat {
        guard let line = lines[row].line else { return 0 }
        return CTLineGetOffsetForStringIndex(line, landing, nil)
    }

    /// O dedo andou (pontos da tela): a posição do texto em que o cursor deve ficar.
    mutating func move(dx: CGFloat, dy: CGFloat) -> Int {
        x = min(max(x + dx, 0), width)
        y = min(max(y + dy, 0), CGFloat(lines.count) * lineHeight)
        // Só troca de linha passando um pouco da divisa: a mão treme e o cursor não fica pulando
        let line = y / lineHeight
        if line < CGFloat(row) - 0.12 || line > CGFloat(row) + 1.12 {
            row = min(max(Int(line), 0), lines.count - 1)
        }
        let current = lines[row]
        guard let shape = current.line else {
            landing = current.start
            return landing
        }
        var index = CTLineGetStringIndexForPosition(shape, CGPoint(x: x, y: 0))
        if index == kCFNotFound { index = current.start }
        index = min(max(index, current.start), current.end)
        // Nunca no meio de um emoji
        if index > 0, index < string.length { index = string.rangeOfComposedCharacterSequence(at: index).location }
        landing = index
        return index
    }
}

/**
 * A lupa: com o espaço segurado, a mensagem aparece no alto do teclado, logo abaixo da caixa de
 * texto, com os dois riscos do teclado da Apple: o colorido, solto, que segue o dedo, e o cinza,
 * na letra em que o cursor vai cair.
 *
 * Fica dentro do teclado porque o iPhone corta tudo o que um teclado desenha acima dele (testado
 * em 24/12/2026, até com janela própria) e só o teclado da Apple move um cursor solto no campo.
 */
final class CursorLens: UIView {
    /// Um pouco maior que na mensagem, para acertar a letra.
    let zoom: CGFloat
    private var drag: CursorDrag
    private let page = Page()
    private let ghost = UIView()
    private let caret = UIView()
    private var scroll: CGFloat = 0

    /// Só as linhas à vista são desenhadas (a memória do teclado é pouca).
    private final class Page: UIView {
        weak var lens: CursorLens?
        override func draw(_ rect: CGRect) {
            if let ctx = UIGraphicsGetCurrentContext() { lens?.drawText(ctx, height: bounds.height) }
        }
    }

    init(drag: CursorDrag, frame: CGRect, dark: Bool) {
        self.drag = drag
        zoom = min(1.2, (frame.width - 32) / drag.width)
        super.init(frame: frame)
        isUserInteractionEnabled = false
        backgroundColor = dark ? UIColor(white: 0.16, alpha: 1) : .white
        layer.cornerRadius = 22
        layer.cornerCurve = .continuous
        clipsToBounds = true
        page.lens = self
        page.isOpaque = false
        page.backgroundColor = .clear
        page.tintColor = dark ? .white : .black
        page.frame = bounds.insetBy(dx: (frame.width - drag.width * zoom) / 2, dy: 0)
        ghost.backgroundColor = UIColor(white: 0.55, alpha: 0.75)
        caret.backgroundColor = UIColor(red: 0.11, green: 0.73, blue: 0.33, alpha: 1)
        for v in [ghost, caret] { v.layer.cornerRadius = 1.25 }
        caret.layer.shadowOpacity = 0.35
        caret.layer.shadowRadius = 3
        caret.layer.shadowOffset = CGSize(width: 0, height: 5)
        addSubview(page)
        page.addSubview(ghost)
        page.addSubview(caret)
        scroll = drag.y * zoom - bounds.height / 2
        update(drag)
    }

    @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

    func update(_ new: CursorDrag) {
        drag = new
        let line = drag.lineHeight * zoom
        let text = CGFloat(drag.lines.count) * line
        let height = bounds.height
        let before = scroll
        // A mensagem corre junto quando o ponteiro chega perto da borda
        let y = drag.y * zoom
        scroll = min(max(scroll, y - height + line), y - line)
        scroll = text <= height ? (text - height) / 2 : min(max(scroll, -8), text - height + 8)
        if scroll != before || page.layer.contents == nil { page.setNeedsDisplay() }
        let tall = line * 0.94
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        caret.frame = CGRect(x: drag.x * zoom - 1.25, y: y - scroll - tall / 2, width: 2.5, height: tall)
        ghost.frame = landingFrame(tall)
        CATransaction.commit()
    }

    private func landingFrame(_ tall: CGFloat) -> CGRect {
        let y = (CGFloat(drag.row) + 0.5) * drag.lineHeight * zoom - scroll
        return CGRect(x: drag.landingX * zoom - 1.25, y: y - tall / 2, width: 2.5, height: tall)
    }

    /// Soltou: o risco colorido encaixa na letra e a lupa some.
    func close() {
        UIView.animate(withDuration: 0.12, delay: 0, options: .curveEaseOut, animations: {
            self.caret.frame = self.landingFrame(self.caret.bounds.height)
        }, completion: { _ in
            UIView.animate(withDuration: 0.12, animations: { self.alpha = 0 }, completion: { _ in self.removeFromSuperview() })
        })
    }

    private func drawText(_ ctx: CGContext, height: CGFloat) {
        let line = drag.lineHeight * zoom
        let first = max(0, Int(scroll / line)), last = min(drag.lines.count - 1, Int((scroll + height) / line))
        guard first <= last else { return }
        ctx.setFillColor(page.tintColor.cgColor)
        ctx.textMatrix = .identity
        for i in first...last {
            guard let shape = drag.lines[i].line else { continue }
            var up: CGFloat = 0, down: CGFloat = 0
            _ = CTLineGetTypographicBounds(shape, &up, &down, nil)
            ctx.saveGState()
            ctx.translateBy(x: 0, y: CGFloat(i) * line - scroll + (line + (up - down) * zoom) / 2)
            ctx.scaleBy(x: zoom, y: -zoom)
            ctx.textPosition = .zero
            CTLineDraw(shape, ctx)
            ctx.restoreGState()
        }
    }
}
