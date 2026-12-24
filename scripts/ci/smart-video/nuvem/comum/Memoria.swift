import Foundation
import os

/// A memória deste processo: é a que conta no limite que o iPhone dá ao teclado.
enum Memoria {
    /// MB que ainda cabem (0 = o iPhone não diz)
    static var livre: Int { Int(os_proc_available_memory() / 1_048_576) }

    static var usada: Int {
        var info = task_vm_info_data_t()
        var quantos = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
        let foi = withUnsafeMutablePointer(to: &info) {
            $0.withMemoryRebound(to: integer_t.self, capacity: Int(quantos)) {
                task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &quantos)
            }
        }
        return foi == KERN_SUCCESS ? Int(info.phys_footprint / 1_048_576) : -1
    }

    static var texto: String { "usa \(usada) MB, livre \(livre) MB" }
}

/// O pico de memória de um passo, medido o tempo todo.
final class Medidor {
    private let usava = Memoria.usada, sobrava = Memoria.livre
    private var pico = 0, minimo = Int.max, andamento = 0.0, rodando = true
    private let trava = NSLock()

    init() {
        pico = usava
        minimo = sobrava
        Thread.detachNewThread { [self] in
            while mede() { usleep(5000) }
        }
    }

    func olha(_ fracao: Double) {
        trava.lock()
        andamento = fracao
        trava.unlock()
    }

    private func mede() -> Bool {
        let agora = Memoria.usada, livre = Memoria.livre
        trava.lock()
        defer { trava.unlock() }
        pico = max(pico, agora)
        minimo = min(minimo, livre)
        return rodando
    }

    func para() -> String {
        _ = mede()
        trava.lock()
        defer { trava.unlock() }
        rodando = false
        return "usava \(usava) → pico \(pico) MB (+\(pico - usava))|livre \(sobrava) → mínimo \(minimo) MB"
    }
}
