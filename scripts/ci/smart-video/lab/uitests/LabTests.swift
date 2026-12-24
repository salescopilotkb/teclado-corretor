import XCTest

/// A pessoa usando o teclado: abre o campo, manda, toca e segura, escolhe Colar.
final class LabTests: XCTestCase {
    private let app = XCUIApplication()
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    private func say(_ text: String) { print("LAB|\(text)") }

    private func wait(_ element: XCUIElement, _ prefix: String, _ timeout: TimeInterval) -> Bool {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            if element.exists, element.label.hasPrefix(prefix) { return true }
            // "Permitir colar?" (não deveria aparecer pelo menu Colar)
            let alert = springboard.alerts.firstMatch
            if alert.exists {
                say("ALERTA|\(alert.label)")
                alert.buttons.element(boundBy: alert.buttons.count - 1).tap()
            }
            usleep(300_000)
        }
        return false
    }

    /// Abre o teclado do laboratório (se vier o da Apple, toca no globo).
    private func openKeyboard() -> Bool {
        let alive = app.staticTexts["vivo"], field = app.textViews["campo"]
        for round in 0..<4 {
            if alive.label.hasPrefix("vivo") { return true }
            if round > 0 { app.buttons["fechar"].tap(); sleep(1) }
            field.tap()
            if wait(alive, "vivo", 12) { return true }
            for name in ["Next keyboard", "Next Keyboard", "Emoji"] where app.buttons[name].exists {
                app.buttons[name].tap()
                if wait(alive, "vivo", 12) { return true }
            }
        }
        return false
    }

    private func paste() -> Bool {
        let field = app.textViews["campo"]
        for _ in 0..<3 {
            field.press(forDuration: 1.1)
            for query in [app.menuItems, app.buttons, app.staticTexts] {
                let item = query["Paste"].firstMatch
                // Pelo meio do botão: pelo elemento, o menu às vezes responde que não está visível
                if item.waitForExistence(timeout: 2) {
                    item.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
                    return true
                }
            }
        }
        return false
    }

    /// O app Mensagens da Apple, no lugar do WhatsApp: alguém de fora aceita o que o teclado copiou?
    /// Só no controle (run.sh); o pedido vai ao teclado direto pelo App Group, que aqui é uma pasta do Mac.
    func testMensagens() {
        let group = URL(fileURLWithPath: ProcessInfo.processInfo.environment["GRUPO"] ?? "/")
        let chat = XCUIApplication(bundleIdentifier: "com.apple.MobileSMS")
        chat.launch()
        for _ in 0..<3 {
            for name in ["Continue", "Not Now", "OK", "Skip", "Close"] where chat.buttons[name].firstMatch.waitForExistence(timeout: 2) {
                chat.buttons[name].firstMatch.tap()
            }
        }
        let row = chat.cells.firstMatch
        if row.waitForExistence(timeout: 30) { row.tap() }
        let field = chat.descendants(matching: .any)["messageBodyField"].firstMatch
        guard field.waitForExistence(timeout: 30) else {
            say("mensagens|SEM O CAMPO")
            print(chat.debugDescription)
            return
        }
        photo("mensagens-0")
        let m4a = "com.apple.m4a-audio", mpeg4 = "public.mpeg-4-audio"
        for (kind, file, mode) in [("1-m4a", "som.m4a", "itens:\(m4a)"), ("2-dois", "som.m4a", "itens:\(m4a),\(mpeg4)"), ("3-ordem", "som.m4a", "dados:\(m4a),\(mpeg4)"),
                                   ("4-ordem-inversa", "som.m4a", "dados:\(mpeg4),\(m4a)"), ("5-arquivo", "som.m4a", "arquivo:\(m4a),\(mpeg4)"), ("6-keycon", "som.m4a", "auto")] {
            let id = "mensagens-\(kind)"
            field.tap()
            sleep(2)
            let command: [String: Any] = ["id": id, "action": mode.contains(":") ? "raw" : "copy", "files": [file], "limitMB": 2000, "mode": mode, "refuse": false]
            try? JSONSerialization.data(withJSONObject: command).write(to: group.appendingPathComponent("lab-command.json"), options: .atomic)
            var message = "SEM RESPOSTA DO TECLADO"
            for _ in 0..<60 {
                if let data = try? Data(contentsOf: group.appendingPathComponent("lab-result.json")),
                   let result = try? JSONSerialization.jsonObject(with: data) as? [String: Any], result["id"] as? String == id {
                    message = "\(result["message"] ?? "?")"
                    break
                }
                sleep(1)
            }
            say("\(id)|copiado: \(message)")
            guard message.hasPrefix("ok") else { photo(id); continue }
            field.press(forDuration: 1.1)
            let item = chat.menuItems["Paste"].firstMatch
            guard item.waitForExistence(timeout: 5) else { say("\(id)|SEM O COLAR"); photo(id); continue }
            item.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
            sleep(6)
            photo("\(id)-colado")
            let send = chat.buttons["sendButton"].firstMatch
            say("\(id)|colado: \(send.exists && send.isEnabled ? "o botão de enviar acendeu" : "SEM O BOTÃO DE ENVIAR")")
            if !send.exists { print(chat.debugDescription); continue }
            send.tap()
            sleep(6)
            photo("\(id)-enviado")
        }
        say("mensagens|fim")
    }

    /// Foto da tela na pasta do resultado
    private func photo(_ name: String) {
        guard let folder = ProcessInfo.processInfo.environment["OUT"] else { return }
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: folder + "/\(name).png"))
    }

    func testEnvio() {
        continueAfterFailure = true
        app.launchEnvironment["LAB_CASES"] = ProcessInfo.processInfo.environment["LAB_CASES"]
        app.launch()
        let state = app.staticTexts["estado"], next = app.buttons["proximo"]
        XCTAssertTrue(next.waitForExistence(timeout: 60))
        guard openKeyboard() else {
            say("O TECLADO NÃO ABRIU|\(app.staticTexts["vivo"].label)")
            print(app.debugDescription)
            XCTFail("o teclado não abriu")
            return
        }
        say("teclado|\(app.staticTexts["vivo"].label)")
        for test in Lab.cases {
            if test.action != "die", !openKeyboard() { say("\(test.id)|O TECLADO NÃO VOLTOU"); break }
            next.tap()
            if test.action == "leave" {
                sleep(12)
                XCUIDevice.shared.press(.home)
                sleep(test.away)
                app.activate()
                // Enquanto o app cresce na tela, um toque cai no botão errado
                sleep(5)
                _ = openKeyboard()
                say("\(test.id)|na volta: \(app.staticTexts["vivo"].label)")
            }
            if test.action == "hide" {
                sleep(8)
                app.buttons["fechar"].tap()
                sleep(test.away)
                say("\(test.id)|fechado: \(app.staticTexts["vivo"].label)|\(state.label.prefix(60))")
                app.textViews["campo"].tap()
                sleep(2)
                _ = openKeyboard()
                say("\(test.id)|na volta: \(app.staticTexts["vivo"].label)")
            }
            guard wait(state, "copiado \(test.id)", test.timeout) else {
                say("\(test.id)|SEM RESPOSTA|\(state.label)|\(app.staticTexts["vivo"].label)")
                continue
            }
            say(state.label)
            guard test.paste, state.label.contains("|ok|") || test.action == "die" else { continue }
            guard paste() else { say("\(test.id)|SEM O COLAR"); continue }
            if !wait(state, "colado \(test.id)", 90) { say("\(test.id)|O COLAR NÃO TERMINOU|\(state.label)"); continue }
            say(state.label)
        }
        say("fim")
    }
}
