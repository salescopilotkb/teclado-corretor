import XCTest

/// O teclado do KEYCON de verdade (com o React Native), num campo de mensagem: abre o Locker,
/// toca em enviar, espera, toca e segura e cola. Precisa do app em modo demonstração (app.sh).
final class AppTests: XCTestCase {
    private let host = XCUIApplication()
    private let keycon = XCUIApplication(bundleIdentifier: "com.keycon.app")

    private func say(_ text: String) { print("LAB|\(text)") }
    private func item(_ id: String) -> XCUIElement { host.descendants(matching: .any)[id].firstMatch }

    private func openKeyboard() -> Bool {
        let field = host.textViews["campo"]
        for round in 0..<4 {
            if round > 0 { host.buttons["fechar"].tap(); sleep(1) }
            field.tap()
            if item("system-btn-files").waitForExistence(timeout: 25) { return true }
            for name in ["Next keyboard", "Next Keyboard"] where host.buttons[name].exists {
                host.buttons[name].tap()
                if item("system-btn-files").waitForExistence(timeout: 25) { return true }
            }
        }
        return false
    }

    private func paste() -> Bool {
        for _ in 0..<3 {
            host.textViews["campo"].press(forDuration: 1.1)
            for query in [host.menuItems, host.buttons, host.staticTexts] {
                let paste = query["Paste"].firstMatch
                // Pelo meio do botão: pelo elemento, o menu às vezes responde que não está visível
                if paste.waitForExistence(timeout: 2) {
                    paste.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
                    return true
                }
            }
        }
        return false
    }

    private func waitState(_ prefix: String, _ timeout: TimeInterval) -> Bool {
        let state = host.staticTexts["estado"], end = Date().addingTimeInterval(timeout)
        while Date() < end {
            if state.label.hasPrefix(prefix) { return true }
            usleep(300_000)
        }
        return false
    }

    /// Toca em enviar e acompanha: quanto a barra mostrou e em quanto tempo o cartão de colar veio.
    private func send(_ id: String, _ timeout: TimeInterval) -> Bool {
        let use = item("use-file-\(id)")
        guard use.waitForExistence(timeout: 10) else { say("\(id)|NÃO ESTÁ NO LOCKER"); return false }
        let start = Date()
        use.tap()
        var bar = 0.0, seen = Set<String>()
        while Date().timeIntervalSince(start) < timeout {
            if item("paste-hint").exists {
                say(String(format: "\(id)|cartão de colar em %.1f s|barra por %.1f s|%@", Date().timeIntervalSince(start), bar, seen.sorted().joined(separator: ", ")))
                return true
            }
            let progress = item("media-progress")
            if progress.exists {
                bar = Date().timeIntervalSince(start)
                let words = progress.label.isEmpty ? progress.staticTexts.firstMatch.label : progress.label
                seen.insert(words.components(separatedBy: CharacterSet.decimalDigits).joined().trimmingCharacters(in: .whitespaces))
            }
            usleep(200_000)
        }
        say("\(id)|SEM O CARTÃO DE COLAR em \(Int(timeout)) s")
        return false
    }

    private func sendAndPaste(_ id: String, _ timeout: TimeInterval) {
        guard send(id, timeout) else { return }
        guard paste() else { say("\(id)|SEM O COLAR"); return }
        say("\(id)|\(waitState("colado", 90) ? "" : "NÃO TERMINOU: ")\(host.staticTexts["estado"].label)")
        // O cartão some com "Entendi"; o próximo envio começa limpo
        if item("paste-hint-ok").exists { item("paste-hint-ok").tap() }
    }

    func testTecladoDoKeycon() {
        continueAfterFailure = true
        host.launch()
        XCTAssertTrue(host.textViews["campo"].waitForExistence(timeout: 60))
        guard openKeyboard() else {
            say("O TECLADO DO KEYCON NÃO ABRIU")
            print(host.debugDescription)
            XCTFail("o teclado não abriu")
            return
        }
        say("teclado do KEYCON aberto")
        item("system-btn-files").tap()
        sleep(3)
        print(host.debugDescription)
        sendAndPaste("pequeno", 60)
        sendAndPaste("v33", 240)
        sendAndPaste("v33", 30)
        // Cancelar no meio da preparação
        let long = item("use-file-longo")
        if long.waitForExistence(timeout: 10) {
            long.tap()
            let cancel = item("media-progress-cancel")
            if cancel.waitForExistence(timeout: 30) {
                sleep(4)
                cancel.tap()
                sleep(1)
                say("longo|cancelado: barra \(item("media-progress").exists ? "AINDA APARECE" : "sumiu"), cartão \(item("paste-hint").exists ? "APARECEU" : "não apareceu")")
            } else {
                say("longo|SEM O BOTÃO CANCELAR")
            }
        }
        // O app prepara os vídeos do Locker sozinho; depois o teclado acha pronto
        keycon.launch()
        sleep(150)
        host.activate()
        sleep(2)
        if openKeyboard() {
            if !item("use-file-longo").exists { item("system-btn-files").tap() }
            sendAndPaste("longo", 240)
            sendAndPaste("gigante", 240)
        }
        say("fim")
    }
}
