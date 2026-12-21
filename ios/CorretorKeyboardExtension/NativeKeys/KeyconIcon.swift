import UIKit

/**
 * Ícones das teclas do teclado novo, desenhados pelo próprio iPhone a partir dos MESMOS
 * desenhos de src/keyboard/components/Icon.tsx (grade 24 × 24, traço arredondado). O JS
 * manda os desenhos no config do KeyconKeysView: mudou lá, muda aqui.
 *
 * Entende o que os ícones usam: caminhos SVG (M L H V C S Q T A Z, maiúsculas e
 * minúsculas), círculos e retângulos arredondados.
 */
struct KeyconIcon {
    struct Shape {
        let path: CGPath
        let fill: Bool
    }

    let shapes: [Shape]

    /// `list`: os desenhos como vêm do JS ([{ d }, { circle: [cx, cy, r] }, { rect: [x, y, w, h, rx] }]).
    init?(_ list: Any?) {
        guard let items = list as? [NSDictionary] else { return nil }
        var shapes: [Shape] = []
        for item in items {
            let fill = (item["fill"] as? Bool) ?? false
            if let d = item["d"] as? String {
                shapes.append(Shape(path: KeyconIcon.path(d), fill: fill))
            } else if let c = item["circle"] as? [NSNumber], c.count == 3 {
                let r = CGFloat(truncating: c[2])
                let rect = CGRect(x: CGFloat(truncating: c[0]) - r, y: CGFloat(truncating: c[1]) - r, width: r * 2, height: r * 2)
                shapes.append(Shape(path: CGPath(ellipseIn: rect, transform: nil), fill: fill))
            } else if let r = item["rect"] as? [NSNumber], r.count == 5 {
                let rect = CGRect(x: CGFloat(truncating: r[0]), y: CGFloat(truncating: r[1]),
                                  width: CGFloat(truncating: r[2]), height: CGFloat(truncating: r[3]))
                let rx = CGFloat(truncating: r[4])
                shapes.append(Shape(path: CGPath(roundedRect: rect, cornerWidth: rx, cornerHeight: rx, transform: nil), fill: fill))
            }
        }
        guard !shapes.isEmpty else { return nil }
        self.shapes = shapes
    }

    /// Uma camada com o ícone no tamanho `size` (pontos), na cor e espessura de traço dadas.
    func layer(size: CGFloat, color: UIColor, strokeWidth: CGFloat = 2) -> CALayer {
        let container = CALayer()
        container.frame = CGRect(x: 0, y: 0, width: size, height: size)
        var scale = CGAffineTransform(scaleX: size / 24, y: size / 24)
        for shape in shapes {
            let layer = CAShapeLayer()
            layer.frame = container.bounds
            layer.path = shape.path.copy(using: &scale)
            layer.strokeColor = color.cgColor
            layer.lineWidth = strokeWidth * size / 24
            layer.lineCap = .round
            layer.lineJoin = .round
            layer.fillColor = shape.fill ? color.cgColor : nil
            layer.contentsScale = UIScreen.main.scale
            container.addSublayer(layer)
        }
        return container
    }

    // MARK: - Caminhos SVG

    private enum Token {
        case command(Character)
        case number(CGFloat)
    }

    private static func tokens(_ d: String) -> [Token] {
        var out: [Token] = []
        let chars = Array(d)
        var i = 0
        while i < chars.count {
            let c = chars[i]
            if c.isLetter && c != "e" && c != "E" {
                out.append(.command(c))
                i += 1
                continue
            }
            guard c == "-" || c == "+" || c == "." || c.isASCII && c.isNumber else {
                i += 1 // espaço ou vírgula
                continue
            }
            var s = ""
            var j = i
            if chars[j] == "-" || chars[j] == "+" {
                s.append(chars[j])
                j += 1
            }
            var dot = false
            var exp = false
            while j < chars.count {
                let ch = chars[j]
                if ch.isASCII && ch.isNumber {
                    s.append(ch)
                } else if ch == "." && !dot && !exp {
                    dot = true
                    s.append(ch)
                } else if (ch == "e" || ch == "E") && !exp {
                    exp = true
                    s.append(ch)
                    if j + 1 < chars.count && (chars[j + 1] == "-" || chars[j + 1] == "+") {
                        j += 1
                        s.append(chars[j])
                    }
                } else {
                    break
                }
                j += 1
            }
            out.append(.number(CGFloat(Double(s) ?? 0)))
            i = max(j, i + 1)
        }
        return out
    }

    static func path(_ d: String) -> CGPath {
        let path = CGMutablePath()
        let list = KeyconIcon.tokens(d)
        var i = 0
        var command: Character = "M"
        var current = CGPoint.zero
        var start = CGPoint.zero
        var lastControl: CGPoint?
        var lastWasCubic = false
        var lastWasQuad = false

        func hasNumber() -> Bool {
            guard i < list.count, case .number = list[i] else { return false }
            return true
        }
        func number() -> CGFloat {
            guard i < list.count, case .number(let v) = list[i] else { return 0 }
            i += 1
            return v
        }

        while i < list.count {
            if case .command(let c) = list[i] {
                command = c
                i += 1
                if c == "Z" || c == "z" {
                    path.closeSubpath()
                    current = start
                    lastWasCubic = false
                    lastWasQuad = false
                    continue
                }
            } else if !hasNumber() {
                i += 1
                continue
            }
            guard hasNumber() else { continue }
            let relative = command.isLowercase
            let base = relative ? current : .zero
            var cubic = false
            var quad = false
            switch command.uppercased() {
            case "M":
                let p = CGPoint(x: base.x + number(), y: base.y + number())
                path.move(to: p)
                current = p
                start = p
                // Pares depois do M são linhas
                command = relative ? "l" : "L"
            case "L":
                let p = CGPoint(x: base.x + number(), y: base.y + number())
                path.addLine(to: p)
                current = p
            case "H":
                let p = CGPoint(x: (relative ? current.x : 0) + number(), y: current.y)
                path.addLine(to: p)
                current = p
            case "V":
                let p = CGPoint(x: current.x, y: (relative ? current.y : 0) + number())
                path.addLine(to: p)
                current = p
            case "C":
                let c1 = CGPoint(x: base.x + number(), y: base.y + number())
                let c2 = CGPoint(x: base.x + number(), y: base.y + number())
                let p = CGPoint(x: base.x + number(), y: base.y + number())
                path.addCurve(to: p, control1: c1, control2: c2)
                lastControl = c2
                current = p
                cubic = true
            case "S":
                let c1 = lastWasCubic && lastControl != nil
                    ? CGPoint(x: 2 * current.x - lastControl!.x, y: 2 * current.y - lastControl!.y) : current
                let c2 = CGPoint(x: base.x + number(), y: base.y + number())
                let p = CGPoint(x: base.x + number(), y: base.y + number())
                path.addCurve(to: p, control1: c1, control2: c2)
                lastControl = c2
                current = p
                cubic = true
            case "Q":
                let c = CGPoint(x: base.x + number(), y: base.y + number())
                let p = CGPoint(x: base.x + number(), y: base.y + number())
                path.addQuadCurve(to: p, control: c)
                lastControl = c
                current = p
                quad = true
            case "T":
                let c = lastWasQuad && lastControl != nil
                    ? CGPoint(x: 2 * current.x - lastControl!.x, y: 2 * current.y - lastControl!.y) : current
                let p = CGPoint(x: base.x + number(), y: base.y + number())
                path.addQuadCurve(to: p, control: c)
                lastControl = c
                current = p
                quad = true
            case "A":
                let rx = number()
                let ry = number()
                let angle = number()
                let large = number() != 0
                let sweep = number() != 0
                let p = CGPoint(x: base.x + number(), y: base.y + number())
                addArc(path, from: current, rx: rx, ry: ry, angle: angle, large: large, sweep: sweep, to: p)
                current = p
            default:
                // Comando desconhecido: pula os números dele
                _ = number()
            }
            lastWasCubic = cubic
            lastWasQuad = quad
        }
        return path
    }

    /// Arco SVG em curvas cúbicas (conversão "endpoint → centro" da especificação do SVG).
    private static func addArc(_ path: CGMutablePath, from p0: CGPoint, rx rxIn: CGFloat, ry ryIn: CGFloat,
                               angle: CGFloat, large: Bool, sweep: Bool, to p1: CGPoint) {
        if p0 == p1 { return }
        var rx = abs(rxIn)
        var ry = abs(ryIn)
        if rx == 0 || ry == 0 {
            path.addLine(to: p1)
            return
        }
        let phi = angle * .pi / 180
        let cosPhi = cos(phi)
        let sinPhi = sin(phi)
        let dx = (p0.x - p1.x) / 2
        let dy = (p0.y - p1.y) / 2
        let x1 = cosPhi * dx + sinPhi * dy
        let y1 = -sinPhi * dx + cosPhi * dy
        // Raio pequeno demais para ligar os dois pontos: cresce na medida certa
        let lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
        if lambda > 1 {
            let s = sqrt(lambda)
            rx *= s
            ry *= s
        }
        let rx2 = rx * rx
        let ry2 = ry * ry
        let num = max(0, rx2 * ry2 - rx2 * y1 * y1 - ry2 * x1 * x1)
        let den = rx2 * y1 * y1 + ry2 * x1 * x1
        var coef = den == 0 ? 0 : sqrt(num / den)
        if large == sweep { coef = -coef }
        let cx1 = coef * (rx * y1 / ry)
        let cy1 = coef * -(ry * x1 / rx)
        let cx = cosPhi * cx1 - sinPhi * cy1 + (p0.x + p1.x) / 2
        let cy = sinPhi * cx1 + cosPhi * cy1 + (p0.y + p1.y) / 2

        func angleBetween(_ ux: CGFloat, _ uy: CGFloat, _ vx: CGFloat, _ vy: CGFloat) -> CGFloat {
            let dot = ux * vx + uy * vy
            let len = sqrt(ux * ux + uy * uy) * sqrt(vx * vx + vy * vy)
            guard len > 0 else { return 0 }
            let a = acos(max(-1, min(1, dot / len)))
            return ux * vy - uy * vx < 0 ? -a : a
        }
        let ux = (x1 - cx1) / rx
        let uy = (y1 - cy1) / ry
        let vx = (-x1 - cx1) / rx
        let vy = (-y1 - cy1) / ry
        let theta1 = angleBetween(1, 0, ux, uy)
        var delta = angleBetween(ux, uy, vx, vy)
        if !sweep && delta > 0 { delta -= 2 * .pi }
        if sweep && delta < 0 { delta += 2 * .pi }

        // Pedaços de até 90°, cada um uma curva cúbica
        let segments = max(1, Int(ceil(abs(delta) / (.pi / 2))))
        let step = delta / CGFloat(segments)
        let k = 4.0 / 3.0 * tan(step / 4)
        func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            let ex = x * rx
            let ey = y * ry
            return CGPoint(x: cosPhi * ex - sinPhi * ey + cx, y: sinPhi * ex + cosPhi * ey + cy)
        }
        var t = theta1
        for _ in 0..<segments {
            let t2 = t + step
            let c1 = point(cos(t) - k * sin(t), sin(t) + k * cos(t))
            let c2 = point(cos(t2) + k * sin(t2), sin(t2) - k * cos(t2))
            path.addCurve(to: point(cos(t2), sin(t2)), control1: c1, control2: c2)
            t = t2
        }
    }
}
