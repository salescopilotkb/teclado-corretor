import UIKit

/**
 * Onde o cursor está no texto enquanto o dedo o leva com o espaço segurado.
 *
 * O iPhone não conta ao teclado onde cada linha quebra na tela, só o texto. Aqui as linhas são
 * calculadas como o campo faz (letra do sistema, quebra entre palavras), com a largura de um
 * campo de mensagem. Assim subir e descer funciona também numa mensagem longa sem Enter.
 */
struct CursorDrag {
    /// Quando o cursor andou pela última vez.
    var movedAt: CFTimeInterval = 0
    /// O texto guardado não vale mais (chegou na borda do pedaço que o iPhone mostrou).
    private(set) var stale = true

    private var text: [Character] = []
    private var pos = 0
    /// Começo de cada linha da tela (posições em `text`).
    private var starts: [Int] = [0]
    /// Distância de cada letra até o começo da linha dela.
    private var xs: [CGFloat] = [0]
    /// Coluna que o cursor quer manter ao subir e descer por linhas curtas.
    private var wantedX: CGFloat?

    private static let font = UIFont.systemFont(ofSize: 17)
    private static var widths: [Character: CGFloat] = [:]
    /// O iPhone costuma cortar textos longos: com este tanto de texto, pode haver mais além da borda.
    private static let mayBeCut = 200

    mutating func load(before: String, after: String, width: CGFloat) {
        let head = Array(before)
        text = head + Array(after)
        pos = head.count
        wantedX = nil
        stale = false
        layout(width)
    }

    /// Quanto o cursor anda no texto (0 = fica onde está).
    mutating func move(chars: Int, lines: Int) -> Int {
        let from = pos
        if chars != 0 {
            wantedX = nil
            let to = pos + chars
            if to < 0 || to > text.count {
                // Além do que o iPhone mostrou: pede mesmo assim (no fim do texto ele ignora) e relê
                stale = true
                pos = min(max(to, 0), text.count)
                return chars
            }
            pos = to
        }
        if lines != 0 {
            let line = self.line(of: pos)
            let target = line + lines
            if target < 0 || target >= starts.count {
                let edge = target < 0 ? 0 : text.count
                // Primeira ou última linha de verdade: fica na coluna. Texto cortado: vai à borda e relê
                if abs(pos - edge) > 0 && text.count >= Self.mayBeCut {
                    pos = edge
                    stale = true
                } else if line != min(max(target, 0), starts.count - 1) {
                    pos = place(on: min(max(target, 0), starts.count - 1))
                }
            } else {
                pos = place(on: target)
            }
        }
        return pos - from
    }

    private func line(of p: Int) -> Int { (starts.lastIndex { $0 <= p }) ?? 0 }

    /// A posição da linha `n` mais perto da coluna que o cursor vinha seguindo.
    private mutating func place(on n: Int) -> Int {
        let x = wantedX ?? xs[pos]
        wantedX = x
        // O fim da linha é antes do Enter ou do espaço em que ela quebra
        let end = n + 1 < starts.count ? starts[n + 1] - 1 : text.count
        var best = starts[n]
        var p = starts[n]
        while p <= max(end, starts[n]) {
            if abs(xs[p] - x) < abs(xs[best] - x) { best = p }
            p += 1
        }
        return best
    }

    private static func width(_ c: Character) -> CGFloat {
        if let w = widths[c] { return w }
        let w = (String(c) as NSString).size(withAttributes: [.font: font]).width
        if widths.count > 400 { widths.removeAll() }
        widths[c] = w
        return w
    }

    private mutating func layout(_ width: CGFloat) {
        starts = [0]
        xs = [CGFloat](repeating: 0, count: text.count + 1)
        var x: CGFloat = 0
        var wordStart = 0
        for i in 0..<text.count {
            let c = text[i]
            xs[i] = x
            if c == "\n" {
                starts.append(i + 1)
                wordStart = i + 1
                x = 0
                continue
            }
            let w = Self.width(c)
            if c == " " {
                x += w
                wordStart = i + 1
                continue
            }
            if x + w > width {
                // Não coube: a palavra desce inteira (ou corta, se for maior que a linha)
                let from = wordStart > starts[starts.count - 1] ? wordStart : i
                if from > starts[starts.count - 1] {
                    starts.append(from)
                    let shift = xs[from]
                    for k in from...i { xs[k] -= shift }
                    x = xs[i]
                }
            }
            x += w
        }
        xs[text.count] = x
    }
}
