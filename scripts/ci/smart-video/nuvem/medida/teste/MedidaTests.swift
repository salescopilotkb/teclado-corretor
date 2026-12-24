import UIKit
import XCTest

/// Cada forma de reduzir um vídeo, num iPhone de verdade: quanto tempo leva, de que tamanho sai e quanta memória
/// gasta em quem pediu. Roda dentro de um app comum, sem robô nem teclado: serve quando a nuvem não aceita a
/// assinatura do outro teste. O resultado sai no texto da falha (de propósito: é o que o painel da nuvem mostra).
final class MedidaTests: XCTestCase {
    private let limite: Int64 = 24 * 1_048_576
    private var linhas: [String] = []

    private func diz(_ texto: String) {
        print("LAB|\(texto)")
        linhas.append(texto)
    }

    func testFormas() {
        var nome = utsname()
        uname(&nome)
        let aparelho = withUnsafeBytes(of: &nome.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
        diz("aparelho \(aparelho) iOS \(UIDevice.current.systemVersion), \(ProcessInfo.processInfo.physicalMemory / 1_048_576) MB de memória")
        let pasta = FileManager.default.temporaryDirectory.appendingPathComponent("videos", isDirectory: true)
        try? FileManager.default.createDirectory(at: pasta, withIntermediateDirectories: true)
        let prontos = expectation(description: "vídeos")
        DispatchQueue.global(qos: .userInitiated).async {
            Videos.faz(em: pasta) { texto in DispatchQueue.main.async { self.diz(texto) } }
            DispatchQueue.main.async { prontos.fulfill() }
        }
        wait(for: [prontos], timeout: 600)
        for video in ["hd", "hdr", "4k", "longo"] {
            for forma in ["iphone", "480", "720", "1.0.169"] { mede(forma, video, pasta) }
        }
        diz("fim")
        XCTFail("RESULTADO\n" + linhas.joined(separator: "\n"))
    }

    private func mede(_ forma: String, _ video: String, _ pasta: URL) {
        let medidor = Medidor(), inicio = Date(), acabou = XCTestExpectation(description: "\(forma) \(video)")
        var resultado = "SEM RESPOSTA"
        Formas.converte(pasta.appendingPathComponent(Videos.arquivo(video)), forma: forma, limite: limite, quadro: { medidor.olha($0) }) { resumo in
            DispatchQueue.main.async {
                resultado = resumo
                acabou.fulfill()
            }
        }
        _ = XCTWaiter.wait(for: [acabou], timeout: 240)
        diz("\(video) \(forma)|\(resultado)|\(String(format: "%.1f s", Date().timeIntervalSince(inicio)))|\(medidor.para())")
    }
}
