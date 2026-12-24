import XCTest

/// A pessoa usando o teclado num iPhone de verdade: liga em Ajustes, toca no campo, manda, toca e segura, cola.
/// O resultado sai no texto da falha do último teste (de propósito: é o que o painel da nuvem mostra).
final class Robo: XCTestCase {
    private let app = XCUIApplication()
    private let ajustes = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
    private let telaInicial = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private static var linhas: [String] = []
    private let nome = "Video Keys"

    private var estado: XCUIElement { app.staticTexts["estado"] }
    private var vivo: XCUIElement { app.staticTexts["vivo"] }
    private var campo: XCUIElement { app.textViews["campo"] }

    override func setUp() { continueAfterFailure = true }

    private func diz(_ texto: String) {
        print("LAB|\(texto)")
        Self.linhas.append(texto)
        XCTContext.runActivity(named: String(texto.prefix(900))) { _ in }
    }

    private func foto(_ titulo: String) {
        let imagem = XCUIScreen.main.screenshot(), anexo = XCTAttachment(screenshot: imagem)
        anexo.name = titulo
        anexo.lifetime = .keepAlways
        add(anexo)
        if let pasta = ProcessInfo.processInfo.environment["OUT"] {
            try? imagem.pngRepresentation.write(to: URL(fileURLWithPath: pasta + "/robo-\(titulo).png"))
        }
    }

    /// Espera o texto começar de um dos jeitos. Um aviso do iPhone no meio é aceito e anotado.
    @discardableResult
    private func espera(_ elemento: XCUIElement, _ comecos: [String], _ segundos: TimeInterval) -> Bool {
        let fim = Date().addingTimeInterval(segundos)
        var volta = 0
        while Date() < fim {
            if elemento.exists {
                let texto = elemento.label
                if comecos.contains(where: { texto.hasPrefix($0) }) { return true }
            }
            volta += 1
            if volta % 10 == 0 { aceitaAviso() }
            usleep(300_000)
        }
        return false
    }

    private func aceitaAviso() {
        let aviso = telaInicial.alerts.firstMatch
        guard aviso.exists else { return }
        diz("aviso do iPhone|\(aviso.label)|\(aviso.buttons.allElementsBoundByIndex.map { $0.label }.joined(separator: " / "))")
        for botao in ["Allow", "Allow Paste", "OK", "Continue"] where aviso.buttons[botao].exists {
            aviso.buttons[botao].tap()
            return
        }
        aviso.buttons.element(boundBy: aviso.buttons.count - 1).tap()
    }

    // MARK: Ajustes

    /// Toca numa linha de Ajustes, rolando a tela se precisar.
    private func toca(_ texto: String, contem: Bool = false) -> Bool {
        let nomeada = NSPredicate(format: contem ? "label CONTAINS[c] %@" : "label ==[c] %@", texto)
        for volta in 0..<5 {
            // Primeiro nas linhas da lista: o título da página às vezes tem o mesmo nome
            let linha = ajustes.cells.descendants(matching: .any).matching(nomeada).firstMatch
            let outra = ajustes.descendants(matching: .any).matching(nomeada).firstMatch
            if linha.waitForExistence(timeout: volta == 0 ? 12 : 2) || outra.exists {
                (linha.exists ? linha : outra).tap()
                sleep(2)
                return true
            }
            ajustes.swipeUp()
        }
        diz("ajustes|NÃO ACHEI \(texto)")
        foto("sem-\(texto)")
        print(ajustes.debugDescription)
        return false
    }

    /// Liga uma chave e confirma o aviso do Acesso Total.
    private func liga(_ texto: String) -> Bool {
        let chave = ajustes.switches.matching(NSPredicate(format: "label CONTAINS[c] %@", texto)).firstMatch
        guard chave.waitForExistence(timeout: 15) else {
            diz("ajustes|SEM A CHAVE \(texto)")
            foto("sem-chave")
            print(ajustes.debugDescription)
            return false
        }
        for _ in 0..<3 {
            if "\(chave.value ?? "")" == "1" { break }
            // O meio da linha não liga: só a chave, na ponta direita
            chave.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
            for alvo in [ajustes, telaInicial] {
                let permitir = alvo.alerts.buttons["Allow"].firstMatch
                if permitir.waitForExistence(timeout: 4) { permitir.tap(); break }
            }
            sleep(2)
        }
        diz("ajustes|\(texto): \(chave.exists ? "\(chave.value ?? "?")" : "a chave sumiu")")
        return chave.exists && "\(chave.value ?? "")" == "1"
    }

    /// Ajustes › o app › Teclados
    private func ligaNaPaginaDoApp() -> Bool {
        app.launch()
        guard app.buttons["ajustes"].waitForExistence(timeout: 60) else { return false }
        app.buttons["ajustes"].tap()
        guard ajustes.wait(for: .runningForeground, timeout: 30) else { diz("ajustes|NÃO ABRIU"); return false }
        sleep(3)
        foto("pagina-do-app")
        return toca("Keyboards") && liga(nome) && liga("Allow Full Access")
    }

    /// Ajustes › Geral › Teclado › Teclados › Adicionar
    private func ligaEmGeral() -> Bool {
        ajustes.terminate()
        ajustes.launch()
        guard toca("General"), toca("Keyboard"), toca("Keyboards") else { return false }
        let nosso = ajustes.cells.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@", nome)).firstMatch
        if !nosso.waitForExistence(timeout: 5) {
            guard toca("Add New Keyboard", contem: true), toca(nome, contem: true) else { return false }
            sleep(2)
        }
        return toca(nome, contem: true) && liga("Allow Full Access")
    }

    // MARK: A conversa

    /// Abre o nosso teclado (se vier o da Apple, toca no globo).
    private func abreTeclado() -> Bool {
        for volta in 0..<5 {
            if vivo.label.hasPrefix("vivo") { return true }
            if volta > 0 { app.buttons["fechar"].tap(); sleep(1) }
            campo.tap()
            if espera(vivo, ["vivo"], 6) { return true }
            for _ in 0..<4 {
                // A explicação que o iPhone mostra no primeiro uso do teclado
                if app.buttons["Continue"].exists { app.buttons["Continue"].tap() }
                guard let globo = ["Next keyboard", "Next Keyboard", "Emoji"].map({ app.buttons[$0].firstMatch }).first(where: { $0.exists }) else { break }
                globo.tap()
                if espera(vivo, ["vivo"], 6) { return true }
            }
        }
        diz("teclado|NÃO ABRIU|\(vivo.label)|no campo: \(campo.value ?? "?")")
        foto("sem-teclado")
        print(app.debugDescription)
        return false
    }

    private func cola() -> Bool {
        for _ in 0..<3 {
            campo.press(forDuration: 1.1)
            for tipo in [app.menuItems, app.buttons, app.staticTexts] {
                let colar = tipo["Paste"].firstMatch
                if colar.waitForExistence(timeout: 2) {
                    // Pelo meio do botão: pelo elemento, o menu às vezes responde que não está visível
                    colar.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
                    return true
                }
            }
        }
        return false
    }

    func test1LigaOTeclado() {
        let ligou = ligaNaPaginaDoApp() || ligaEmGeral()
        app.launch()
        let abriu = ligou && abreTeclado()
        diz("teclado|ligou: \(ligou), abriu: \(abriu), \(vivo.label)")
        foto("teclado")
        XCTAssertTrue(abriu, Self.linhas.joined(separator: "\n"))
    }

    func test2Videos() {
        app.launchArguments = ["-videos"]
        app.launch()
        // A nuvem encerra tudo aos 45 min: os últimos passos não podem ficar de fora
        let limite = Date().addingTimeInterval(28 * 60)
        guard espera(estado, ["pronto"], 600) else {
            diz("os vídeos não ficaram prontos|\(estado.label)")
            return XCTFail(Self.linhas.joined(separator: "\n"))
        }
        diz("vídeos|\(app.staticTexts["registro"].value ?? "?")")
        for caso in Caso.todos {
            if Date() > limite, caso.tipo != .memoria { diz("\(caso.id)|sem tempo"); app.buttons["pula"].tap(); continue }
            guard abreTeclado() else { break }
            app.buttons["proximo"].tap()
            if caso.sai {
                sleep(8)
                XCUIDevice.shared.press(.home)
                sleep(45)
                app.activate()
                sleep(4)
                diz("\(caso.id)|na volta: \(abreTeclado()) \(vivo.label)")
            }
            let pronto = espera(estado, ["feito \(caso.id)", "fechou \(caso.id)"], 300)
            diz("\(pronto ? "" : "SEM RESPOSTA|\(caso.id)|\(vivo.label)|")\(estado.label)")
            // O iPhone fechou o teclado no meio do envio: a pessoa abre de novo e toca outra vez
            for vez in 1...5 where caso.tipo == .envio && estado.label.hasPrefix("fechou") && Date() < limite {
                guard abreTeclado() else { break }
                app.buttons["repete"].tap()
                espera(estado, ["feito \(caso.id)", "fechou \(caso.id)"], 300)
                diz("de novo (\(vez))|\(estado.label)")
            }
            guard caso.tipo == .envio, estado.label.contains("|"), estado.label.contains("COPIOU") else { continue }
            guard cola() else { diz("\(caso.id)|SEM O COLAR"); foto("sem-colar"); continue }
            let colou = espera(estado, ["colado \(caso.id)"], 90)
            diz("\(colou ? "" : "O COLAR NÃO TERMINOU|")\(estado.label)")
        }
        foto("fim")
        diz("fim")
        XCTFail("RESULTADO\n" + Self.linhas.joined(separator: "\n"))
    }
}
