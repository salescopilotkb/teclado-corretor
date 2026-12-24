import XCTest

/// Confere cada passo e diz o que não saiu como devia: o run.sh procura "LAB|REPROVADO".
class LabJudge: XCTestCase {
    private var rejected: [String] = []

    func say(_ text: String) { print("LAB|\(text)") }

    func check(_ id: String, _ ok: Bool, _ what: String) {
        if ok { return }
        rejected.append(id)
        say("REPROVADO|\(id)|\(what)")
    }

    /// Sem o "fim", o teste parou no meio.
    func finish() {
        say("fim")
        XCTAssertTrue(rejected.isEmpty, "reprovados: \(rejected.joined(separator: ", "))")
    }

    /// Os arquivos do laboratório: começo do sha → nome (run.sh)
    private lazy var originals: [String: String] = {
        let folder = ProcessInfo.processInfo.environment["OUT"] ?? ""
        let list = (try? String(contentsOfFile: folder + "/arquivos.txt", encoding: .utf8)) ?? ""
        let lines = list.components(separatedBy: "\n").map { $0.components(separatedBy: " ") }.filter { $0.count == 2 }
        return Dictionary(lines.map { ($0[0], $0[1]) }, uniquingKeysWith: { first, _ in first })
    }()

    /// O que chegou na conversa: "colado id|nome tamanho sha=… 8.0 s 1280x720 som=1 + …|0.2 s|…" (LabHost).
    /// `limitMB`: tinha de chegar uma versão menor, de até isso; sem ele, os mesmos bytes de `wanted`.
    func checkPasted(_ id: String, _ label: String, _ wanted: [String], limitMB: Int? = nil) {
        let parts = label.components(separatedBy: "|")
        let files = (parts.count > 1 ? parts[1] : "").components(separatedBy: " + ").map { $0.components(separatedBy: " ") }.filter { $0.count == 7 }
        check(id, files.count == wanted.count, "chegaram \(files.count) de \(wanted.count)")
        let names = files.map { originals[String($0[2].dropFirst(4))] ?? "outro" }
        guard let limitMB = limitMB else {
            check(id, names.sorted() == wanted.sorted(), "chegou \(names.joined(separator: ", "))")
            return
        }
        let seconds = ["02-33mb.mp4": 8.0, "06-longo.mp4": 180, "07-1gb.mp4": 70]
        for (file, name) in zip(files, wanted) {
            check(id, !names.contains(name), "chegou o original")
            check(id, (Int(file[1]) ?? .max) <= limitMB << 20, "chegou com \(file[1]) bytes")
            check(id, abs((Double(file[3]) ?? 0) - (seconds[name] ?? 0)) <= 1 && file[6] == "som=1", "chegou com \(file[3]) s, \(file[6])")
        }
    }
}
