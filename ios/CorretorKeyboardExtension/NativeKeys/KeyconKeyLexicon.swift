import Foundation

/**
 * "Tecla invisível" do teclado novo (KeyconKeysView) sem esperar o JavaScript.
 *
 * O JS manda uma vez as chaves do dicionário (minúsculas, sem acento, na mesma ordem de
 * src/keyboard/typing/lexicon.ts) com a posição de cada palavra na lista de frequência.
 * O peso é o mesmo de lá (1 / (rank + 50)) e `logProb` é a mesma conta do
 * nextLetterLogProb: a chance de cada letra ser a próxima da palavra.
 *
 * Tudo num bloco só de bytes (as ~40 mil chaves somam ~400 KB): pouca memória no teclado.
 */
final class KeyconKeyLexicon {
    /// O dicionário em uso (troca junto com o idioma de digitação).
    private(set) static var current: KeyconKeyLexicon?

    let lang: String
    /// As chaves, uma depois da outra (UTF-8).
    private let bytes: [UInt8]
    /// Onde começa cada chave em `bytes` (uma posição a mais no fim).
    private let starts: [Int32]
    /// Soma acumulada dos pesos, na ordem das chaves.
    private let cumulative: [Double]

    /// Último começo de palavra consultado (cada toque pergunta por várias letras).
    private var cachePrefix: [UInt8]?
    private var cacheTotal: Double = 0

    private var count: Int { starts.count - 1 }

    private init(lang: String, bytes: [UInt8], starts: [Int32], cumulative: [Double]) {
        self.lang = lang
        self.bytes = bytes
        self.starts = starts
        self.cumulative = cumulative
    }

    /// Monta fora da fila principal: a lista vem do JS com uma linha "chave\trank" por palavra.
    static func load(lang: String, text: String) {
        DispatchQueue.global(qos: .utility).async {
            guard let lexicon = parse(lang: lang, text: text) else { return }
            DispatchQueue.main.async { current = lexicon }
        }
    }

    private static func parse(lang: String, text: String) -> KeyconKeyLexicon? {
        var bytes: [UInt8] = []
        bytes.reserveCapacity(text.utf8.count)
        var starts: [Int32] = [0]
        var cumulative: [Double] = [0]
        var sum = 0.0
        var inRank = false
        var rank = 0
        let closeLine = {
            if inRank {
                sum += 1.0 / Double(rank + 50)
                starts.append(Int32(bytes.count))
                cumulative.append(sum)
            } else {
                // Linha sem posição: a chave não entra
                bytes.removeLast(bytes.count - Int(starts[starts.count - 1]))
            }
            inRank = false
            rank = 0
        }
        for b in text.utf8 {
            switch b {
            case 0x0A: closeLine()
            case 0x09: inRank = true
            default:
                if inRank {
                    if b >= 0x30 && b <= 0x39 { rank = rank * 10 + Int(b - 0x30) }
                } else {
                    bytes.append(b)
                }
            }
        }
        if inRank || bytes.count > Int(starts[starts.count - 1]) { closeLine() }
        guard starts.count > 1 else { return nil }
        return KeyconKeyLexicon(lang: lang, bytes: bytes, starts: starts, cumulative: cumulative)
    }

    /// Como o toKey do JS: minúsculas e sem acento ("João" → "joao").
    static func key(_ word: String) -> [UInt8] {
        Array(word.lowercased().folding(options: .diacriticInsensitive, locale: nil).utf8)
    }

    /// Chave `i` comparada com `key`, byte a byte (a mesma ordem do JS para estas chaves).
    private func compare(_ i: Int, _ key: [UInt8]) -> Int {
        let s = Int(starts[i])
        let n = Int(starts[i + 1]) - s
        let m = key.count
        var k = 0
        while k < n && k < m {
            let a = bytes[s + k]
            let b = key[k]
            if a != b { return a < b ? -1 : 1 }
            k += 1
        }
        return n == m ? 0 : (n < m ? -1 : 1)
    }

    /// Primeira chave >= `key`.
    private func lowerBound(_ key: [UInt8]) -> Int {
        var lo = 0
        var hi = count
        while lo < hi {
            let mid = (lo + hi) >> 1
            if compare(mid, key) < 0 { lo = mid + 1 } else { hi = mid }
        }
        return lo
    }

    /// Soma dos pesos das palavras que começam com `prefix` (0xFF nunca aparece em UTF-8).
    private func weight(_ prefix: [UInt8]) -> Double {
        let start = lowerBound(prefix)
        let end = lowerBound(prefix + [0xFF])
        return cumulative[end] - cumulative[start]
    }

    /// log P(próxima letra = `letter` | a palavra começa com `prefix`), suavizado como no JS.
    /// nil quando o dicionário não conhece nenhuma palavra com esse começo.
    func logProb(prefix: [UInt8], letter: UInt8) -> Double? {
        let total: Double
        if let cached = cachePrefix, cached == prefix {
            total = cacheTotal
        } else {
            total = weight(prefix)
            cachePrefix = prefix
            cacheTotal = total
        }
        guard total > 0 else { return nil }
        let hit = weight(prefix + [letter])
        let smoothing = 0.003
        return log((hit + smoothing * total) / (total * (1 + 26 * smoothing)))
    }
}
