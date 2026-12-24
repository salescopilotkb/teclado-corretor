import XCTest

/// O teclado do KEYCON de verdade (com o React Native), num campo de mensagem: abre o Locker,
/// toca em enviar, espera, toca e segura e cola. Precisa do app em modo demonstração (app.sh).
final class AppTests: XCTestCase {
    private let host = XCUIApplication()
    private let keycon = XCUIApplication(bundleIdentifier: "com.keycon.app")
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    private var pastes = 0

    private func say(_ text: String) { print("LAB|\(text)") }

    /// Quantas versões prontas há no App Group (no simulador, o teste lê o disco do Mac: ver run.sh)
    private func ready() -> Int {
        let folder = (ProcessInfo.processInfo.environment["GRUPO"] ?? "") + "/Library/Caches/smart-video"
        return ((try? FileManager.default.contentsOfDirectory(atPath: folder)) ?? []).filter { $0.hasSuffix(".json") }.count
    }
    /// A hora da última versão gravada: vale também quando ela troca uma que já existia
    private func lastReady() -> Date {
        let folder = URL(fileURLWithPath: (ProcessInfo.processInfo.environment["GRUPO"] ?? "") + "/Library/Caches/smart-video")
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
        return files.filter { $0.pathExtension == "json" }
            .compactMap { try? $0.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate }.max() ?? .distantPast
    }
    private func item(_ id: String) -> XCUIElement { host.descendants(matching: .any)[id].firstMatch }

    /// Ajustes › Geral › Teclado › Teclados › KEYCON › Permitir Acesso Total, como a pessoa faz.
    /// Sem ele o teclado não copia nada: só mostra o aviso para ligar.
    private func allowFullAccess() {
        let settings = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
        settings.launch()
        for name in ["General", "Keyboard", "Keyboards", "KEYCON"] {
            let named = NSPredicate(format: name == "KEYCON" ? "label CONTAINS[c] %@" : "label == %@", name)
            // Primeiro nas linhas da lista: o título da página às vezes tem o mesmo nome
            let row = settings.cells.descendants(matching: .any).matching(named).firstMatch
            let other = settings.descendants(matching: .any).matching(named).firstMatch
            guard row.waitForExistence(timeout: 30) || other.waitForExistence(timeout: 5) else {
                say("acesso total|NÃO ACHEI \(name) em Ajustes")
                print(settings.debugDescription)
                return
            }
            (row.exists ? row : other).tap()
            sleep(1)
        }
        let access = settings.switches["Allow Full Access"].firstMatch
        guard access.waitForExistence(timeout: 30) else {
            say("acesso total|SEM O BOTÃO")
            print(settings.debugDescription)
            return
        }
        let before = "\(access.value ?? "?")"
        if before != "1" {
            // O meio da linha não liga: só a chave, na ponta direita
            access.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
            let allow = settings.alerts.buttons["Allow"].firstMatch
            if allow.waitForExistence(timeout: 15) { allow.tap() }
            sleep(2)
        }
        say("acesso total|estava \(before), ficou \(access.value ?? "?")")
        if "\(access.value ?? "?")" != "1" { print(settings.debugDescription) }
        settings.terminate()
    }

    private func openKeyboard() -> Bool {
        let field = host.textViews["campo"]
        for round in 0..<4 {
            if round > 0 { host.buttons["fechar"].tap(); sleep(1) }
            // Pela ponta de baixo: no meio, o cursor cairia dentro do texto que já está ali
            field.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.95)).tap()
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
                    // Se o toque do robô cai com o menu ainda entrando, o iPhone pergunta antes de colar
                    let alert = springboard.alerts.firstMatch
                    if alert.waitForExistence(timeout: 2) {
                        say("ALERTA|\(alert.label)")
                        alert.buttons.element(boundBy: alert.buttons.count - 1).tap()
                    }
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

    private func firstLabel(_ element: XCUIElementSnapshot) -> String {
        if !element.label.isEmpty { return element.label }
        return element.children.lazy.map { self.firstLabel($0) }.first { !$0.isEmpty } ?? ""
    }

    private func labels(_ element: XCUIElementSnapshot) -> [String] {
        (element.label.isEmpty ? [] : [element.label]) + element.children.flatMap { self.labels($0) }
    }

    /// Todo o texto do cartão. Num vídeo, ele nunca pode oferecer o app KEYCON.
    private func card() -> String {
        guard let seen = try? item("paste-hint").snapshot() else { return "SEM O CARTÃO" }
        return (item("paste-hint-share").exists ? "OFERECE O APP: " : "") + Array(Set(labels(seen))).sorted().joined(separator: " · ")
    }

    /// Pede ao laboratório uma falha de iPhone de verdade (Falhas.m; vazio = nenhuma)
    private func fake(_ failures: [String: Any]) {
        writeToGroup("lab-falhas.json", failures)
        sleep(1)
    }

    private func writeToGroup(_ name: String, _ value: [String: Any]) {
        let file = URL(fileURLWithPath: ProcessInfo.processInfo.environment["GRUPO"] ?? "/").appendingPathComponent(name)
        try? JSONSerialization.data(withJSONObject: value).write(to: file, options: .atomic)
    }

    /// Toca em enviar e acompanha: quanto a barra mostrou e em quanto tempo o cartão de colar veio.
    /// `closed`: fecha o teclado no meio (como quem rola a conversa) e abre de novo depois.
    private func send(_ id: String, _ timeout: TimeInterval, closed: UInt32 = 0) -> Bool {
        let use = item("use-file-\(id)")
        // Ao fechar, o teclado volta para as letras. O mesmo botão abre e fecha o Locker: só toca
        // de novo se ele não abriu mesmo (na CI, a lista demora)
        for _ in 0..<2 where !use.exists {
            item("system-btn-files").tap()
            _ = use.waitForExistence(timeout: 45)
        }
        guard use.exists else {
            say("\(id)|NÃO ESTÁ NO LOCKER")
            print(host.debugDescription)
            return false
        }
        let start = Date()
        use.tap()
        if closed > 0 {
            sleep(4)
            say("\(id)|antes de fechar: barra \(item("media-progress").exists)")
            host.buttons["fechar"].tap()
            sleep(closed)
            say("\(id)|fechado: teclado na tela \(item("system-btn-files").exists)")
            say("\(id)|na volta: \(openKeyboard() ? "teclado do KEYCON" : "NÃO VOLTOU")")
        }
        var bar = 0.0, seen = Set<String>()
        while Date().timeIntervalSince(start) < timeout {
            if item("paste-hint").exists {
                say(String(format: "\(id)|cartão de colar em %.1f s|barra por %.1f s|%@", Date().timeIntervalSince(start), bar, seen.sorted().joined(separator: ", ")) + "|\(card())")
                return true
            }
            let progress = item("media-progress")
            // Uma leitura só: a barra pode sumir entre "existe?" e "o que diz?", e isso derruba o teste
            if progress.exists, let seenBar = try? progress.snapshot() {
                bar = Date().timeIntervalSince(start)
                let words = firstLabel(seenBar)
                seen.insert(words.components(separatedBy: CharacterSet.decimalDigits).joined().trimmingCharacters(in: .whitespaces))
            }
            usleep(200_000)
        }
        say("\(id)|SEM O CARTÃO DE COLAR em \(Int(timeout)) s")
        return false
    }

    private func useProduct() -> Bool {
        // O cartão é uma peça só para o iPhone: o "Usar" fica dentro dele, na ponta direita
        let folder = item("folder-pasta1"), card = item("product-p1")
        if !card.exists {
            if !folder.exists { item("system-btn-products").tap() }
            guard folder.waitForExistence(timeout: 30) else { say("produto|SEM A PASTA"); return false }
            folder.tap()
        }
        guard card.waitForExistence(timeout: 30) else { say("produto|SEM O PRODUTO"); return false }
        card.coordinate(withNormalizedOffset: CGVector(dx: 0.89, dy: 0.65)).tap()
        return true
    }

    /// Produto com foto: o texto entra no toque; a foto (lenta) vem depois. Cancelar tira o texto, mesmo se
    /// o teclado fechou e abriu no meio, e tocar de novo com ele ainda no campo não repete
    private func product() {
        func text() -> String { host.textViews["campo"].value as? String ?? "" }
        func field() -> String { "\(text().components(separatedBy: "Produto azul").count - 1) vez(es) no campo, \(text().count) letras" }
        func cancel(_ step: String) {
            let button = item("media-progress-cancel")
            if button.waitForExistence(timeout: 10) { button.tap() } else { say("produto|\(step): SEM O BOTÃO CANCELAR") }
            sleep(2)
            say("produto|\(step), cancelado: \(text().isEmpty ? "o texto saiu do campo" : "SOBROU \(field()): \(text())")")
        }
        func close(_ seconds: UInt32) -> Bool {
            host.buttons["fechar"].tap()
            sleep(seconds)
            if openKeyboard() { return true }
            say("produto|O TECLADO NÃO VOLTOU")
            return false
        }
        guard useProduct() else { return }
        sleep(3)
        say("produto|3 s depois do toque: \(field()), cartão \(item("paste-hint").exists)")
        cancel("com o teclado aberto")
        guard useProduct() else { return }
        sleep(2)
        guard close(2) else { return }
        say("produto|fechou e abriu: \(field())")
        cancel("fechou e abriu")
        guard useProduct() else { return }
        sleep(3)
        guard close(120) else { return }
        say("produto|na volta: cartão \(item("paste-hint").waitForExistence(timeout: 20) ? "apareceu" : "NÃO APARECEU"), \(field())")
        if item("paste-hint-ok").exists { item("paste-hint-ok").tap() }
        guard useProduct() else { return }
        sleep(2)
        say("produto|tocou de novo: \(field())")
        cancel("tocou de novo")
        guard useProduct() else { return }
        say("produto|mais uma vez: cartão \(item("paste-hint").waitForExistence(timeout: 150) ? "apareceu" : "NÃO APARECEU"), \(field())")
        guard paste() else { say("produto|SEM O COLAR"); return }
        pastes += 1
        say("produto|\(waitState("colado #\(pastes)", 60) ? "" : "NÃO TERMINOU: ")\(host.staticTexts["estado"].label)")
        if item("paste-hint-ok").exists { item("paste-hint-ok").tap() }
    }

    /// Os downloads interrompidos que o app guardou para continuar
    private func parts() -> Int {
        let folder = (ProcessInfo.processInfo.environment["APPDATA"] ?? "") + "/tmp/smart-video-part"
        return ((try? FileManager.default.contentsOfDirectory(atPath: folder)) ?? []).count
    }

    private func sendAndPaste(_ id: String, _ timeout: TimeInterval, closed: UInt32 = 0) {
        guard send(id, timeout, closed: closed) else { return }
        guard paste() else { say("\(id)|SEM O COLAR"); return }
        pastes += 1
        say("\(id)|\(waitState("colado #\(pastes)", 90) ? "" : "NÃO TERMINOU: ")\(host.staticTexts["estado"].label)")
        // O cartão some com "Entendi"; o próximo envio começa limpo
        if item("paste-hint-ok").exists { item("paste-hint-ok").tap() }
    }

    /// O que falha num iPhone de verdade, e no simulador não: o vídeo grande tem de ir para a conversa do
    /// mesmo jeito, e o cartão nunca pode oferecer o app.
    func testVideoPesado() {
        continueAfterFailure = true
        fake([:])
        allowFullAccess()
        host.launch()
        XCTAssertTrue(host.textViews["campo"].waitForExistence(timeout: 60))
        guard openKeyboard() else {
            say("O TECLADO DO KEYCON NÃO ABRIU")
            print(host.debugDescription)
            XCTFail("o teclado não abriu")
            return
        }
        // O iPhone não deixa converter de jeito nenhum: vai o original, e na segunda vez na hora
        fake(["teclado": true, "iphone": true])
        sendAndPaste("v33", 120)
        sendAndPaste("v33", 30)
        // Quase sem memória
        fake(["livreMB": 4])
        sendAndPaste("longo", 400)
        // O iPhone mata o teclado no meio da conversão: ele volta, avisa, e o segundo toque manda
        fake([:])
        let huge = item("use-file-gigante")
        if !huge.exists { item("system-btn-files").tap() }
        if huge.waitForExistence(timeout: 45) {
            huge.tap()
            let bar = item("media-progress"), start = Date()
            while Date().timeIntervalSince(start) < 180 {
                if bar.exists, let seen = try? bar.snapshot(), firstLabel(seen).contains("Prepar") { break }
                usleep(300_000)
            }
            sleep(3)
            say("gigante|antes de morrer: barra \(bar.exists)")
            writeToGroup("lab-mata.json", [:])
            sleep(5)
            say("gigante|na volta: \(openKeyboard() ? "teclado do KEYCON" : "NÃO VOLTOU")|\(item("paste-hint").waitForExistence(timeout: 20) ? card() : "SEM O AVISO")")
            if item("paste-hint-ok").exists { item("paste-hint-ok").tap() }
            sendAndPaste("gigante", 400)
        } else {
            say("gigante|NÃO ESTÁ NO LOCKER")
        }
        say("fim")
    }

    func testTecladoDoKeycon() {
        continueAfterFailure = true
        allowFullAccess()
        host.launch()
        XCTAssertTrue(host.textViews["campo"].waitForExistence(timeout: 60))
        guard openKeyboard() else {
            say("O TECLADO DO KEYCON NÃO ABRIU")
            print(host.debugDescription)
            XCTFail("o teclado não abriu")
            return
        }
        say("teclado do KEYCON aberto")
        sendAndPaste("pequeno", 90)
        print(host.debugDescription)
        product()
        // O cartão dura 90 s: com o teclado fechado, o tempo dele não corre
        sendAndPaste("v33", 240, closed: 150)
        sendAndPaste("v33", 30)
        // Cancelar no meio da preparação
        let long = item("use-file-longo")
        if long.waitForExistence(timeout: 10) {
            long.tap()
            let cancel = item("media-progress-cancel")
            if cancel.waitForExistence(timeout: 30) {
                sleep(4)
                cancel.tap()
                let tapped = Date(), bar = item("media-progress")
                while bar.exists, Date().timeIntervalSince(tapped) < 20 { usleep(200_000) }
                let seconds = String(format: "%.1f", Date().timeIntervalSince(tapped))
                say("longo|cancelado: barra \(bar.exists ? "AINDA APARECE" : "sumiu") \(seconds) s depois do toque, cartão \(item("paste-hint").exists ? "APARECEU" : "não apareceu")")
            } else {
                say("longo|SEM O BOTÃO CANCELAR")
            }
        }
        // O app prepara os vídeos do Locker sozinho; depois o teclado acha pronto
        let before = ready(), start = Date()
        keycon.launch()
        sleep(20)
        print(keycon.debugDescription)
        while Date().timeIntervalSince(start) < 1000, ready() < before + 2 { sleep(3) }
        say("app|\(ready() - before) de 2 vídeos prontos em \(Int(Date().timeIntervalSince(start))) s")
        // Começou o que demora: o app sai da frente no meio, e o iPhone fecha o processo dele
        sleep(20)
        XCUIDevice.shared.press(.home)
        sleep(4)
        let kept = parts()
        keycon.terminate()
        sleep(2)
        keycon.launch()
        let again = Date()
        while Date().timeIntervalSince(again) < 240, lastReady() < again { sleep(2) }
        say("app|fechado no meio do download: \(kept) parte guardada, \(lastReady() >= again ? "pronto" : "NÃO FICOU PRONTO") \(Int(Date().timeIntervalSince(again))) s depois de reabrir")
        host.activate()
        sleep(5)
        if openKeyboard() {
            sendAndPaste("longo", 60)
            sendAndPaste("gigante", 60)
        }
        say("fim")
    }
}
