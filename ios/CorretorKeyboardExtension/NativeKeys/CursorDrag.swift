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
    private struct Line {
        let start: Int
        /// Última posição em que o cursor para nesta linha.
        let end: Int
        let line: CTLine?
    }

    private var lines: [Line] = []
    private let string: NSString
    private let width: CGFloat
    private let lineHeight: CGFloat
    private var x: CGFloat = 0
    private var y: CGFloat = 0
    private var row = 0

    init(text: NSString, pos: Int, width: CGFloat) {
        string = text
        self.width = width
        // O tamanho de letra que a pessoa escolheu nos Ajustes do iPhone
        let font = UIFont.preferredFont(forTextStyle: .body)
        lineHeight = font.lineHeight
        let setter = CTTypesetterCreateWithAttributedString(NSAttributedString(string: text as String, attributes: [.font: font]))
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
        guard let shape = current.line else { return current.start }
        var index = CTLineGetStringIndexForPosition(shape, CGPoint(x: x, y: 0))
        if index == kCFNotFound { index = current.start }
        index = min(max(index, current.start), current.end)
        // Nunca no meio de um emoji
        if index > 0, index < string.length { index = string.rangeOfComposedCharacterSequence(at: index).location }
        return index
    }
}
