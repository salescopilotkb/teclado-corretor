import UIKit

/// Teclado do laboratório: faz o que o app pede pelo App Group, com o código do KEYCON.
final class LabKeyboard: UIInputViewController {
    private let label = UILabel()
    private static var last = ""
    private static weak var shared: LabKeyboard?
    private var timer: Timer?
    /// Um envio por vez: o pedido seguinte espera o anterior, que o teste pode ter desistido de esperar
    private static var busy = false
    /// Quantas vezes o teclado saiu da tela e voltou, e quantas o iPhone avisou que o app saiu e voltou
    private static var trips = [0, 0, 0, 0]
    private static let followHost: Void = {
        for (index, name) in [(2, Notification.Name.NSExtensionHostDidEnterBackground), (3, .NSExtensionHostWillEnterForeground)] {
            NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { _ in trips[index] += 1 }
        }
    }()

    /// Dois pedaços de download esquecidos: o de dois dias atrás tem de sair do disco; o de agora, ficar
    private static let leftovers: Void = {
        for (name, days) in [("velho", 2.0), ("novo", 0)] {
            let file = FileManager.default.temporaryDirectory.appendingPathComponent("CFNetworkDownload_\(name).tmp")
            try? Data(count: 1000).write(to: file)
            try? FileManager.default.setAttributes([.modificationDate: Date(timeIntervalSinceNow: -days * 86400)], ofItemAtPath: file.path)
        }
    }()

    /// Os pedaços de downloads no disco, sem os dois acima
    private static func loose() -> Int {
        let files = (try? FileManager.default.contentsOfDirectory(atPath: NSTemporaryDirectory())) ?? []
        return files.filter { $0.hasPrefix("CFNetworkDownload_") && !["CFNetworkDownload_velho.tmp", "CFNetworkDownload_novo.tmp"].contains($0) }.count
    }

    /// O que o relatório dos testes anotou neste envio: de que forma cada vídeo foi reduzido
    private static func steps(since start: Date) -> String {
        guard let data = try? Data(contentsOf: Lab.file("Library/Caches/smart-video-report.json")),
              let entries = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else { return "" }
        return entries.filter { ($0["at"] as? Double ?? 0) >= start.timeIntervalSince1970 * 1000 && ($0["step"] as? String == "keyboard" || $0["late"] != nil) }.map { entry in
            if entry["late"] != nil { return "confirmou depois" }
            let failed = (entry["failures"] as? [[String: Any]] ?? []).map { "\($0["way"] ?? "?") erro \($0["error"] ?? "?")" }
            let last = entry["original"] != nil ? "original" : entry["error"].map { "ERRO \($0)" } ?? "\(entry["way"] ?? "como está")"
            return (failed + [last]).joined(separator: " > ")
        }.joined(separator: " + ")
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        Self.shared = self
        _ = Self.leftovers
        _ = Self.followHost
        view.backgroundColor = .systemTeal
        label.numberOfLines = 0
        label.font = .systemFont(ofSize: 20)
        label.textAlignment = .center
        label.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(label)
        let height = view.heightAnchor.constraint(equalToConstant: 260)
        height.priority = UILayoutPriority(999)
        NSLayoutConstraint.activate([
            height,
            label.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
            label.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12),
            label.centerYAnchor.constraint(equalTo: view.centerYAnchor),
        ])
        label.text = "Teclado do laboratório"
        // Como o teclado do KEYCON: anota a forma que estava em uso quando o iPhone o fechou
        _ = KeyconSmartVideo.takeUnfinished()
        if MediaPasteboard.takeStopped() {
            label.text = "AVISO: o envio anterior parou"
            Lab.write("lab-stopped.json", ["count": (Lab.read("lab-stopped.json")?["count"] as? Int ?? 0) + 1])
        }
        timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in self?.tick() }
        tick()
    }

    // Como no teclado do KEYCON (KeyboardViewController)
    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        Self.trips[1] += 1
        MediaPasteboard.isOnScreen = true
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        Self.trips[0] += 1
        if Self.shared === self { MediaPasteboard.isOnScreen = false }
    }

    /// A ficha de um produto: quanto dela o iPhone mostra ao teclado, e se apagar letra por letra a tira inteira
    private func readBack(_ id: String) {
        let text = "*Tênis azul 👟*\nCalçados\n*R$ 199,00*\n\nNumeração: 38 a 43\n\nLeve e macio, para correr todo dia. Frete grátis.\n\n*Ver no site*\nhttps://loja.example/tenis-azul"
        let proxy = textDocumentProxy
        proxy.insertText("Oi! " + text)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
            let seen = proxy.documentContextBeforeInput ?? ""
            for _ in 0..<text.count { proxy.deleteBackward() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                let left = proxy.documentContextBeforeInput ?? ""
                Lab.write("lab-result.json", ["id": id, "message": "vê \(seen.count) de \(text.count + 4) letras: \(seen.debugDescription); apagou e sobrou \(left.debugDescription)"])
                for _ in 0..<4 { proxy.deleteBackward() }
            }
        }
    }

    private func tick() {
        Lab.write("lab-alive.json", [
            "pid": Int(getpid()), "at": Date().timeIntervalSince1970, "full": hasFullAccess,
            "trips": "teclado saiu \(Self.trips[0]) e voltou \(Self.trips[1]), app saiu \(Self.trips[2]) e voltou \(Self.trips[3])",
        ])
        guard let command = Lab.read("lab-command.json"), let id = command["id"] as? String, id != Self.last else { return }
        Self.last = id
        // Cada pedido uma vez só, mesmo se o teclado abrir de novo no meio
        if Lab.read("lab-started.json")?["id"] as? String == id { return }
        Lab.write("lab-started.json", ["id": id])
        run(id, command)
    }

    private func run(_ id: String, _ command: [String: Any]) {
        let action = command["action"] as? String ?? "copy"
        if action == "die" { exit(0) }
        if action == "text" {
            let start = Date()
            UIPasteboard.general.string = "oi"
            Lab.write("lab-result.json", ["id": id, "message": "ok", "seconds": round(Date().timeIntervalSince(start) * 10) / 10])
            return
        }
        if action == "context" {
            readBack(id)
            return
        }
        if action == "raw" {
            let files = command["files"] as? [String] ?? []
            Lab.write("lab-result.json", ["id": id, "message": Lab.rawCopy(files.first ?? "", command["mode"] as? String ?? "data")])
            return
        }
        if action == "full", Lab.read("lab-disk-on.json") == nil {
            Lab.write("lab-disk.json", ["path": NSTemporaryDirectory()])
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.run(id, command) }
            return
        }
        // O disco de 40 MB do caso "cheio" demora a sair
        if Self.busy || action != "full" && Lab.read("lab-disk-on.json") != nil {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.run(id, command) }
            return
        }
        Self.busy = true
        Lab.write("lab-falhas.json", command["falhas"] as? [String: Any] ?? [:])
        let defaults = UserDefaults(suiteName: Lab.group)
        defaults?.set(command["limitMB"] as? Int ?? 24, forKey: "smartVideo.limitMB")
        defaults?.set(command["mode"] as? String ?? "auto", forKey: "smartVideo.copyMode")
        let urls = (command["files"] as? [String] ?? []).map { Lab.server + $0 }
        let meter = Memory()
        let start = Date()
        var phases: [String] = []
        label.text = id
        MediaPasteboard.copy(urls, progress: { phase, value in
            DispatchQueue.main.async {
                if phases.last != phase {
                    phases.append(phase)
                    // No meio da conversão, e não do download
                    if action == "kill", phase == "optimize" {
                        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { kill(getpid(), SIGKILL) }
                    }
                }
                self.label.text = "\(id)\n\(phase) \(Int(value * 100))%"
            }
        }) { result in
            Self.busy = false
            let peak = meter.stop()
            var message = "ok"
            if case .failure(let error) = result { message = error.reason.localizedDescription }
            self.label.text = "\(id)\n\(message)"
            let seconds = round(Date().timeIntervalSince(start) * 10) / 10
            // Cancelado, ou sem espaço: o pedaço já baixado sai do disco logo depois da resposta
            DispatchQueue.main.asyncAfter(deadline: .now() + (["cancel", "full"].contains(action) ? 1 : 0)) {
                Lab.write("lab-result.json", [
                    "id": id, "message": message, "seconds": seconds,
                    "baseMB": meter.base, "peakMB": peak, "stall": round(meter.stall * 10) / 10, "phases": phases.joined(separator: "+"),
                    "types": UIPasteboard.general.types.joined(separator: ","), "items": UIPasteboard.general.numberOfItems,
                    "loose": Self.loose(), "steps": Self.steps(since: start),
                ])
                if action == "full" { try? FileManager.default.removeItem(at: Lab.file("lab-disk.json")) }
            }
        }
        if action == "cancel" {
            DispatchQueue.main.asyncAfter(deadline: .now() + 8) { MediaPasteboard.cancel() }
        }
    }
}

/// O pico de memória do teclado durante o envio, e quanto tempo ele ficou sem responder ao toque.
private final class Memory {
    let base: Int
    private(set) var stall: TimeInterval = 0
    private var peak = 0
    private var asked: Date?
    private var running = true
    private let lock = NSLock()

    init() {
        base = Memory.footprint()
        peak = base
        Thread.detachNewThread { [self] in
            while true {
                lock.lock()
                let go = running
                peak = max(peak, Memory.footprint())
                if let asked = asked {
                    stall = max(stall, Date().timeIntervalSince(asked))
                } else {
                    asked = Date()
                    DispatchQueue.main.async {
                        self.lock.lock()
                        self.asked = nil
                        self.lock.unlock()
                    }
                }
                lock.unlock()
                if !go { return }
                usleep(10_000)
            }
        }
    }

    func stop() -> Int {
        lock.lock()
        defer { lock.unlock() }
        running = false
        return max(peak, Memory.footprint())
    }

    static func footprint() -> Int {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
        let status = withUnsafeMutablePointer(to: &info) {
            $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
                task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
            }
        }
        return status == KERN_SUCCESS ? Int(info.phys_footprint / 1_048_576) : -1
    }
}
