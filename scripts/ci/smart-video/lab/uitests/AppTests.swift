import XCTest

/// O teclado do KEYCON de verdade (com o React Native), num campo de mensagem: abre o Locker,
/// toca em enviar, espera, toca e segura e cola. Precisa do app em modo demonstração (app.sh).
final class AppTests: LabJudge {
    private let host = XCUIApplication()
    private let keycon = XCUIApplication(bundleIdentifier: "com.keycon.app")
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    private var pastes = 0

    /// O App Group (no simulador, o teste lê o disco do Mac: ver run.sh)
    private var group: String { ProcessInfo.processInfo.environment["GRUPO"] ?? "" }

    /// Quantas versões prontas há nele
    private func ready() -> Int {
        let folder = group + "/Library/Caches/smart-video"
        return ((try? FileManager.default.contentsOfDirectory(atPath: folder)) ?? []).filter { $0.hasSuffix(".json") }.count
    }
    /// A hora da última versão gravada: vale também quando ela troca uma que já existia
    private func lastReady() -> Date {
        let folder = URL(fileURLWithPath: group + "/Library/Caches/smart-video")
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
        check("acesso total", "\(access.value ?? "?")" == "1", "não ligou")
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

    /// Todo o texto do cartão. Só o de áudio pode falar do app KEYCON.
    private func card(_ id: String) -> String {
        guard let seen = try? item("paste-hint").snapshot() else { return "SEM O CARTÃO" }
        let text = Array(Set(labels(seen))).sorted().joined(separator: " · ")
        if id != "audio" { check(id, !item("paste-hint-share").exists && !text.contains("KEYCON"), "o cartão manda para o app: \(text)") }
        return text
    }

    /// O cartão de colar, e não o aviso de que o envio parou (o mesmo lugar, sem o "Não avisar novamente").
    private var asksToPaste: Bool { item("paste-hint-off").exists }

    private func closeCard() {
        if item("paste-hint-ok").exists { item("paste-hint-ok").tap() }
    }

    /// Pede ao laboratório uma falha de iPhone de verdade (Falhas.m; vazio = nenhuma)
    private func fake(_ failures: [String: Any]) {
        writeToGroup("lab-falhas.json", failures)
        sleep(1)
    }

    private func writeToGroup(_ name: String, _ value: [String: Any]) {
        let file = URL(fileURLWithPath: group).appendingPathComponent(name)
        try? JSONSerialization.data(withJSONObject: value).write(to: file, options: .atomic)
    }

    /// Toca no "Enviar" do arquivo, dentro do Locker.
    private func tapUse(_ id: String) -> Bool {
        let use = item("use-file-\(id)")
        // Ao fechar, o teclado volta para as letras. O mesmo botão abre e fecha o Locker: só toca
        // de novo se ele não abriu mesmo (na CI, a lista demora)
        for _ in 0..<2 where !use.exists {
            item("system-btn-files").tap()
            _ = use.waitForExistence(timeout: 45)
        }
        guard use.exists else {
            check(id, false, "não está no Locker")
            print(host.debugDescription)
            return false
        }
        // A segunda fila fica abaixo da dobra
        for _ in 0..<3 where use.frame.midY > item("files-tab").frame.maxY {
            item("files-tab").swipeUp()
            sleep(1)
        }
        use.tap()
        return true
    }

    /// Toca em enviar e acompanha: quanto a barra mostrou e em quanto tempo o cartão de colar veio.
    /// `closed`: fecha o teclado no meio (como quem rola a conversa) e abre de novo depois.
    private func send(_ id: String, _ timeout: TimeInterval, closed: UInt32 = 0) -> Bool {
        guard tapUse(id) else { return false }
        let start = Date()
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
                if !asksToPaste {
                    // O envio parou: a pessoa tocaria de novo
                    check(id, false, "em \(Int(Date().timeIntervalSince(start))) s, um aviso no lugar do cartão de colar: \(card(id))")
                    closeCard()
                    guard tapUse(id) else { return false }
                    continue
                }
                say(String(format: "\(id)|cartão de colar em %.1f s|barra por %.1f s|%@", Date().timeIntervalSince(start), bar, seen.sorted().joined(separator: ", ")) + "|\(card(id))")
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
        check(id, false, "SEM O CARTÃO DE COLAR em \(Int(timeout)) s")
        return false
    }

    private func useProduct() -> Bool {
        // O cartão é uma peça só para o iPhone: o "Usar" fica dentro dele, na ponta direita
        let folder = item("folder-pasta1"), card = item("product-p1")
        if !card.exists {
            if !folder.exists { item("system-btn-products").tap() }
            guard folder.waitForExistence(timeout: 30) else { check("produto", false, "SEM A PASTA"); return false }
            folder.tap()
        }
        guard card.waitForExistence(timeout: 30) else { check("produto", false, "SEM O PRODUTO"); return false }
        card.coordinate(withNormalizedOffset: CGVector(dx: 0.89, dy: 0.65)).tap()
        return true
    }

    /// Produto com foto: o texto entra no toque; a foto (lenta) vem depois. Cancelar tira o texto, mesmo se
    /// o teclado fechou e abriu no meio, e tocar de novo com ele ainda no campo não repete
    private func product() {
        func text() -> String { host.textViews["campo"].value as? String ?? "" }
        func once(_ step: String) {
            let times = text().components(separatedBy: "Produto azul").count - 1
            say("produto|\(step): \(times) vez(es) no campo, \(text().count) letras")
            check("produto", times == 1, "\(step): o texto devia estar uma vez no campo")
        }
        func cancel(_ step: String) {
            let button = item("media-progress-cancel"), there = button.waitForExistence(timeout: 10)
            check("produto", there, "\(step): sem o botão Cancelar")
            if there { button.tap() }
            sleep(2)
            let left = text()
            say("produto|\(step), cancelado: \(left.isEmpty ? "o texto saiu do campo" : "sobrou \(left)")")
            check("produto", left.isEmpty, "\(step): cancelou, e o texto ficou no campo")
        }
        func close(_ seconds: UInt32) -> Bool {
            host.buttons["fechar"].tap()
            sleep(seconds)
            let back = openKeyboard()
            check("produto", back, "o teclado não voltou")
            return back
        }
        func waitCard(_ step: String) {
            let came = item("paste-hint").waitForExistence(timeout: 200)
            say("produto|\(step): \(came ? card("produto") : "SEM O CARTÃO")")
            check("produto", came && asksToPaste, "\(step): não veio o cartão de colar")
        }
        guard useProduct() else { return }
        sleep(3)
        once("3 s depois do toque")
        cancel("com o teclado aberto")
        guard useProduct() else { return }
        sleep(2)
        guard close(2) else { return }
        once("fechou e abriu")
        cancel("fechou e abriu")
        guard useProduct() else { return }
        sleep(3)
        // O iPhone suspende o teclado no meio do download: na volta, ele continua sozinho
        guard close(120) else { return }
        waitCard("na volta")
        once("na volta")
        closeCard()
        guard useProduct() else { return }
        sleep(2)
        once("tocou de novo")
        cancel("tocou de novo")
        guard useProduct() else { return }
        waitCard("mais uma vez")
        once("mais uma vez")
        pasteAndCheck("produto", "foto.jpg")
    }

    /// Os downloads interrompidos que o app guardou para continuar
    private func parts() -> Int {
        let folder = (ProcessInfo.processInfo.environment["APPDATA"] ?? "") + "/tmp/smart-video-part"
        return ((try? FileManager.default.contentsOfDirectory(atPath: folder)) ?? []).count
    }

    /// `limitMB`: ver `checkPasted`
    private func pasteAndCheck(_ id: String, _ file: String, limitMB: Int? = nil) {
        guard paste() else { return check(id, false, "SEM O COLAR") }
        pastes += 1
        let state = host.staticTexts["estado"], done = waitState("colado #\(pastes)", 90)
        say("\(id)|\(state.label)")
        check(id, done, "o Colar não terminou")
        if done { checkPasted(id, state.label, [file], limitMB: limitMB) }
        // O cartão some com "Entendi"; o próximo envio começa limpo
        closeCard()
    }

    private func sendAndPaste(_ id: String, _ file: String, _ timeout: TimeInterval, limitMB: Int? = nil, closed: UInt32 = 0) {
        if send(id, timeout, closed: closed) { pasteAndCheck(id, file, limitMB: limitMB) }
    }

    /// Abre a conversa com o teclado do KEYCON. Os vídeos começam sem nada pronto, também quando os dois testes
    /// rodam no mesmo simulador.
    private func start() -> Bool {
        continueAfterFailure = true
        keycon.terminate()
        for name in ["smart-video", "smart-video-src"] { try? FileManager.default.removeItem(atPath: group + "/Library/Caches/" + name) }
        fake([:])
        allowFullAccess()
        host.launch()
        XCTAssertTrue(host.textViews["campo"].waitForExistence(timeout: 60))
        if openKeyboard() { return true }
        say("O TECLADO DO KEYCON NÃO ABRIU")
        print(host.debugDescription)
        XCTFail("o teclado não abriu")
        return false
    }

    /// O que falha num iPhone de verdade, e no simulador não: o vídeo grande tem de ir para a conversa do
    /// mesmo jeito, e o cartão nunca pode oferecer o app.
    func testVideoPesado() {
        guard start() else { return }
        // O iPhone não deixa converter de jeito nenhum: vai o original, e na segunda vez na hora
        fake(["teclado": true, "iphone": true])
        sendAndPaste("v33", "02-33mb.mp4", 120)
        sendAndPaste("v33", "02-33mb.mp4", 30)
        // Quase sem memória
        fake(["livreMB": 4])
        sendAndPaste("longo", "06-longo.mp4", 500, limitMB: 24)
        // O iPhone mata o teclado no meio da conversão: ele volta, avisa, e o segundo toque manda
        fake([:])
        if tapUse("gigante") {
            let bar = item("media-progress"), began = Date()
            var converting = false
            while !converting, Date().timeIntervalSince(began) < 300 {
                if bar.exists, let seen = try? bar.snapshot() { converting = firstLabel(seen).contains("Prepar") }
                usleep(300_000)
            }
            check("gigante", converting, "não chegou a converter")
            sleep(3)
            say("gigante|antes de morrer: barra \(bar.exists)")
            writeToGroup("lab-mata.json", [:])
            sleep(5)
            check("gigante", openKeyboard(), "o teclado não voltou")
            let warned = item("paste-hint").waitForExistence(timeout: 20) && !asksToPaste
            say("gigante|na volta: \(card("gigante"))")
            check("gigante", warned, "voltou sem avisar que o envio parou")
            closeCard()
            sendAndPaste("gigante", "07-1gb.mp4", 400, limitMB: 24)
        }
        // Os outros tipos: colam os mesmos bytes, e só o áudio pode oferecer o app
        sendAndPaste("foto", "foto.jpg", 40)
        sendAndPaste("pdf", "folheto.pdf", 40)
        sendAndPaste("audio", "som.m4a", 40)
        finish()
    }

    func testTecladoDoKeycon() {
        guard start() else { return }
        say("teclado do KEYCON aberto")
        sendAndPaste("pequeno", "5.mp4", 90)
        print(host.debugDescription)
        product()
        // Com o teclado fechado por mais tempo do que o iPhone dá: na volta, o envio continua sozinho.
        // (O cartão dura 90 s, e o tempo dele não corre com o teclado fechado)
        sendAndPaste("v33", "02-33mb.mp4", 400, limitMB: 24, closed: 150)
        sendAndPaste("v33", "02-33mb.mp4", 30, limitMB: 24)
        // Cancelar no meio da preparação
        if tapUse("longo") {
            let cancel = item("media-progress-cancel"), bar = item("media-progress")
            let there = cancel.waitForExistence(timeout: 30)
            sleep(4)
            check("longo", there && cancel.exists, "sem o botão Cancelar")
            if cancel.exists { cancel.tap() }
            let tapped = Date()
            while bar.exists, Date().timeIntervalSince(tapped) < 20 { usleep(200_000) }
            let seconds = String(format: "%.1f", Date().timeIntervalSince(tapped))
            say("longo|cancelado: barra \(bar.exists ? "ainda aparece" : "sumiu") \(seconds) s depois do toque, cartão \(item("paste-hint").exists ? "apareceu" : "não apareceu")")
            check("longo", !bar.exists && !item("paste-hint").exists, "não cancelou")
        }
        // O app prepara os vídeos do Locker sozinho; depois o teclado acha pronto
        let before = ready(), start = Date()
        keycon.launch()
        sleep(20)
        print(keycon.debugDescription)
        while Date().timeIntervalSince(start) < 1000, ready() < before + 2 { sleep(3) }
        say("app|\(ready() - before) de 2 vídeos prontos em \(Int(Date().timeIntervalSince(start))) s")
        check("app", ready() >= before + 2, "os vídeos não ficaram prontos")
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
        say("app|fechado no meio do download: \(kept) parte guardada, \(Int(Date().timeIntervalSince(again))) s depois de reabrir")
        check("app", lastReady() >= again, "não terminou o que ficou no meio")
        host.activate()
        sleep(5)
        let back = openKeyboard()
        check("app", back, "o teclado não voltou")
        if back {
            sendAndPaste("longo", "06-longo.mp4", 60, limitMB: 24)
            sendAndPaste("gigante", "07-1gb.mp4", 60, limitMB: 24)
        }
        finish()
    }
}
