import UIKit
import ImageIO
import UniformTypeIdentifiers
import os

/**
 * MediaPasteboard — envio de fotos, vídeos e áudios pelo teclado do iPhone.
 * ---------------------------------------------------------------------------
 * A Apple não deixa um teclado colocar imagem no campo da conversa. A saída: o teclado baixa o arquivo e COPIA (área de
 * transferência); a pessoa toca e segura no campo e escolhe "Colar".
 *
 * O "Colar" do campo só aparece quando o app da conversa aceita o TIPO que foi
 * copiado. Por isso o tipo é descoberto pelos primeiros bytes do arquivo (o
 * servidor às vezes diz "application/octet-stream", e sites mandam WebP/AVIF com
 * nome .jpg). O áudio dos atalhos e do Locker não passa por aqui: vai pelo AudioShare. Formato que nenhum app cola não é copiado: o teclado avisa o motivo.
 *
 * Vídeos (KeyconSmartVideo): o que já está pronto no App Group nem é baixado; o que
 * não serve ou passa do limite ganha uma versão menor, feita aqui mesmo. Nada acima do
 * limite (24 MB) sai do teclado. O app KEYCON nunca é aberto nem oferecido
 * por causa de um vídeo.
 *
 * Tela apagada ou outro app na frente: o iPhone para o download e a conversão. O que já
 * baixou fica guardado, e o envio continua sozinho quando o teclado volta (`obtain`).
 *
 * Memória: a extensão tem pouca (a Apple não diz quanta; já mediram de 77 a 177 MB,
 * conforme o iPhone) e passar disso fecha o teclado no meio da cópia (o "Colar" não
 * aparecia). O arquivo é baixado e lido do disco, a foto que precisa virar JPEG é
 * reduzida pelo ImageIO sem abrir inteira, e o arquivo grande é entregue POR ARQUIVO
 * (NSItemProvider), sem passar pela memória do teclado.
 *
 * Precisa do Acesso Total (internet + área de transferência).
 */
enum MediaPasteboard {

    /// Até aqui o conteúdo vai na memória (e continua copiado mesmo se o teclado fechar);
    /// acima, por arquivo. Também depende da memória livre na hora (ver `write`).
    static let maxInMemoryBytes = 24 * 1024 * 1024
    /// Maior arquivo que os apps de conversa recebem (documento no WhatsApp: 2 GB).
    static let maxFileBytes: Int64 = 2 * 1024 * 1024 * 1024
    /// Foto convertida para JPEG: lado maior (os apps de conversa reduzem para menos que isso).
    static let maxImagePixels = 2560
    /// Quantas vezes o envio continua sozinho depois de parar (tela apagada, outro app, conexão caída).
    private static let maxTries = 8
    /// Quantas vezes tenta de novo a cópia que o iPhone recusou (1, 2, 4 e 8 s depois, sem contar
    /// o tempo com o teclado suspenso).
    private static let maxCopyTries = 4
    /// Quantos baixam ao mesmo tempo: o mesmo que o iPhone deixa por servidor. Para quem espera na
    /// fila dele também corre o minuto sem resposta, e numa internet lenta os últimos falhavam.
    private static let maxDownloads = 4

    /// O teclado está aberto (KeyboardViewController).
    static var isOnScreen = true { didSet { follow() } }
    /// O app da conversa está atrás de outro, ou a tela apagou: o teclado nem sempre recebe o aviso de que fechou.
    private static var hostIsAway = false { didSet { follow() } }
    /// Aberto e à vista: só assim o iPhone deixa baixar e converter sem prazo.
    private static var isActive = true

    private static let followHost: Void = {
        let center = NotificationCenter.default
        center.addObserver(forName: .NSExtensionHostDidEnterBackground, object: nil, queue: .main) { _ in hostIsAway = true }
        center.addObserver(forName: .NSExtensionHostWillEnterForeground, object: nil, queue: .main) { _ in hostIsAway = false }
    }()

    /// Ao sair da tela, o envio pede de novo o tempo a mais, se o iPhone não deu quando ele começou; ao
    /// voltar, continua o que parou.
    private static func follow() {
        let active = isOnScreen && !hostIsAway
        guard active != isActive else { return }
        isActive = active
        KeyconSmartVideo.isOnScreen = active
        if active { current?.wake() } else { current?.stayAwake() }
    }

    /// O áudio M4A, com o nome que o iPhone dá ao arquivo .m4a. O outro nome (public.mpeg-4-audio) conta
    /// também como vídeo: mesmo com os dois, o app Mensagens mandava "AUDIO.mp4 · Vídeo".
    private static let m4a = UTType("com.apple.m4a-audio") ?? .mpeg4Audio

    /// Andamento: "download" ou "optimize", de 0 a 1.
    typealias Progress = (_ phase: String, _ fraction: Double) -> Void

    enum Failure: LocalizedError {
        case noFullAccess
        case badUrl
        case download
        /// A conexão caiu no meio do download: dá para continuar de onde parou
        case dropped
        case tooBig
        case noSpace
        case unsupported
        case notAudio
        case share
        case pasteboard
        case cancelled

        var errorDescription: String? {
            switch self {
            case .noFullAccess:
                return "Ligue o Acesso Total do KEYCON (Ajustes › Geral › Teclado › Teclados › KEYCON) para enviar arquivos pelo teclado."
            case .badUrl: return "Link do arquivo inválido."
            case .download, .dropped: return "Não foi possível baixar o arquivo. Confira a internet."
            case .tooBig: return "Arquivo grande demais para colar na conversa (máximo de 2 GB)."
            case .noSpace: return "Falta espaço no iPhone para baixar o arquivo."
            case .unsupported: return "Este formato de arquivo não pode ser colado na conversa."
            case .notAudio: return "Este arquivo não é um áudio que dá para enviar na conversa."
            case .share: return "Não foi possível abrir o compartilhamento."
            case .pasteboard: return "Não foi possível copiar o arquivo. Tente de novo."
            case .cancelled: return "Envio cancelado."
            }
        }
    }

    /// Por que o envio não deu certo e, com vários arquivos, qual deles falhou (a partir de 0).
    struct CopyError: Error {
        let reason: Error
        let index: Int?
    }

    /// Vários arquivos com vídeo, áudio ou documento: o WhatsApp cola várias fotos, mas só o primeiro
    /// vídeo, e os outros se perdiam sem aviso. Eles vão todos juntos pelo compartilhamento do iPhone.
    struct Together {
        /// O nome de cada arquivo, na ordem dos links
        let names: [String]
        /// Abre a folha com os arquivos prontos; responde nil quando ela abriu
        let open: (_ files: [URL], _ done: @escaping (Error?) -> Void) -> Void
    }

    /// O que vai para a área de transferência.
    private enum Entry {
        /// Foto: { tipo: conteúdo } (um ou mais tipos)
        case data([String: Any], bytes: Int)
        /// Vídeo, áudio, documento: o arquivo no disco e o tipo dele
        case file(URL, type: String, bytes: Int)

        var bytes: Int {
            switch self {
            case .data(_, let bytes), .file(_, _, let bytes): return bytes
            }
        }

        /// Foto (as fotos o WhatsApp cola juntas)
        var isImage: Bool {
            if case .data = self { return true }
            return false
        }

        var types: [String] {
            switch self {
            case .data(let item, _): return Array(item.keys)
            case .file(_, let type, _): return [type]
            }
        }
    }

    /// Um dos arquivos do envio.
    private struct Item {
        let index: Int
        let url: URL
        /// "Como arquivo": os bytes como estão, sem otimizar
        let original: Bool
        let job: Job
        let meter: Meter
        let turn: Turn
    }

    /// A vez de um arquivo baixar. Acaba com o download (ou a falha) dele, e o próximo começa.
    private final class Turn {
        private let lock = NSLock()
        private var next: (() -> Void)?

        init(next: @escaping () -> Void) { self.next = next }

        func end() {
            lock.lock()
            let start = next
            next = nil
            lock.unlock()
            start?()
        }
    }

    /// Um envio: os downloads dele (para parar) e a pasta dos arquivos baixados.
    private final class Job {
        let folder: URL
        private let urls: [URL]
        /// "Como arquivo": não usa o vídeo que outro envio deixou baixado
        private let original: Bool
        let together: Together?
        private let lock = NSLock()
        private var downloads: [(task: URLSessionDownloadTask, url: URL)] = []
        private var stopped = false
        private var asleep = false
        /// Quando o tempo a mais acabar, é para parar? Sim, se o iPhone deu mesmo esse tempo ou se o
        /// teclado já estava fora da tela: ele vai ser suspenso. Na tela e sem o tempo, o envio segue.
        private var pausesAtEnd = false
        private var byPerson = false
        private var keeping = true
        private var waiting: [UUID: () -> Void] = [:]
        private var hold: DispatchSemaphore?

        init(_ urls: [URL], original: Bool, together: Together?) {
            self.urls = urls
            self.original = original
            self.together = urls.count > 1 ? together : nil
            folder = Job.root.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        }

        private func locked<T>(_ body: () -> T) -> T {
            lock.lock()
            defer { lock.unlock() }
            return body()
        }

        /// Não vai mais sair: a pessoa cancelou ou um dos arquivos falhou
        var isStopped: Bool { locked { stopped } }
        /// A pessoa tocou em Cancelar (e não um erro num dos arquivos)
        var isCancelled: Bool { locked { byPerson } }

        func add(_ task: URLSessionDownloadTask, url: URL) {
            let late: (stop: Bool, keep: Bool) = locked {
                downloads.append((task: task, url: url))
                return (stop: stopped || asleep, keep: keeping)
            }
            if late.stop { halt(task, url: url, keep: late.keep) }
        }

        /// Para um download. `keep`: o que já baixou fica no disco, para continuar depois.
        private func halt(_ task: URLSessionDownloadTask, url: URL, keep: Bool, then done: (() -> Void)? = nil) {
            guard keep else {
                KeyconSmartVideo.discard(task)
                return
            }
            task.cancel(byProducingResumeData: { part in
                KeyconSmartVideo.keepPart(part, for: url)
                self.dropIfGivenUp()
                done?()
            })
        }

        /// Depois de Cancelar, ou sem espaço, nada do que baixou fica no disco: nem o que esperava para
        /// continuar, nem o que um download guardou bem neste instante. O envio "como arquivo" só tira o
        /// pedaço dele: o vídeo que outro envio baixou inteiro é daquele.
        func dropIfGivenUp() {
            guard locked({ stopped && !keeping }) else { return }
            for url in urls {
                if original {
                    KeyconSmartVideo.dropPart(KeyconSmartVideo.takePart(for: url))
                } else {
                    KeyconSmartVideo.dropDownload(for: url)
                }
            }
        }

        /// `keep`: outro arquivo falhou, e o que já baixou destes fica para a próxima tentativa
        /// (senão, sai do disco: a pessoa cancelou, ou falta espaço).
        func stop(byPerson: Bool = false, keep: Bool) {
            var running: [(task: URLSessionDownloadTask, url: URL)] = []
            var waits: [() -> Void] = []
            let keeping: Bool = locked {
                stopped = true
                self.byPerson = self.byPerson || byPerson
                self.keeping = self.keeping && keep
                running = downloads
                downloads = []
                waits = Array(waiting.values)
                waiting = [:]
                return self.keeping
            }
            for download in running { halt(download.task, url: download.url, keep: keeping) }
            if keeping { KeyconSmartVideo.interruptAll() } else { KeyconSmartVideo.cancelAll() }
            dropIfGivenUp()
            if !keeping { KeyconSmartVideo.dropStrandedParts() }
            waits.forEach { $0() }
        }

        /// O iPhone vai suspender o teclado: guarda no disco o que já baixou, para continuar na
        /// volta mesmo se ele fechar o teclado nesse meio-tempo.
        private func pause() {
            var late: [() -> Void] = []
            let running: [(task: URLSessionDownloadTask, url: URL)] = locked {
                asleep = true
                late = Array(waiting.values)
                waiting = [:]
                defer { downloads = [] }
                return downloads
            }
            // Quem já esperava para tentar de novo não pode pedir mais tempo agora: começa outra espera
            late.forEach { self.wait(0, then: $0) }
            let saved = DispatchGroup()
            for download in running {
                saved.enter()
                halt(download.task, url: download.url, keep: true) { saved.leave() }
            }
            _ = saved.wait(timeout: .now() + 2)
        }

        /// Espera um pouco antes de continuar; se o envio parar nesse meio-tempo, segue na hora. Fora da
        /// tela, espera a volta (`wake`): quem pede mais tempo logo depois de o iPhone avisar que ele acabou
        /// tem o teclado fechado, e não só suspenso.
        func wait(_ seconds: Double, then work: @escaping () -> Void) {
            let id = UUID()
            let now: (stopped: Bool, away: Bool) = locked {
                if !stopped { waiting[id] = work }
                return (stopped: stopped, away: asleep || !MediaPasteboard.isActive)
            }
            if now.stopped {
                work()
                return
            }
            let go = {
                let work: (() -> Void)? = self.locked { self.waiting.removeValue(forKey: id) }
                work?()
            }
            let main = DispatchQueue.main
            guard now.away else {
                main.asyncAfter(deadline: .now() + seconds, execute: go)
                return
            }
            // Sem o aviso da volta: passados dez segundos, ou o iPhone não vai suspender o teclado, ou já
            // suspendeu e ele acabou de voltar. Dá para continuar, com o mesmo segundo do `wake`
            main.asyncAfter(deadline: .now() + 10) { main.asyncAfter(deadline: .now() + 1, execute: go) }
        }

        /// O teclado voltou para a tela: continua o que esperava por isso. Só um segundo depois, quando o
        /// iPhone já conta com ele na frente: antes disso, recusaria a conversão.
        func wake() {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
                guard MediaPasteboard.isActive else { return }
                let works: [() -> Void] = self.locked {
                    defer { self.waiting = [:] }
                    return Array(self.waiting.values)
                }
                works.forEach { $0() }
            }
        }

        /// Pede ao iPhone uns segundos a mais se a tela apagar ou a pessoa trocar de app no meio.
        /// Quando acabam, o envio para e continua de onde parou na volta.
        func stayAwake() {
            let mine = DispatchSemaphore(value: 0)
            let busy: Bool = locked {
                asleep = false
                if hold != nil { return true }
                hold = mine
                pausesAtEnd = !MediaPasteboard.isActive
                return false
            }
            if busy { return }
            ProcessInfo.processInfo.performExpiringActivity(withReason: "KEYCON: baixar o arquivo") { [weak self] expired in
                if expired {
                    self?.timeIsUp()
                } else {
                    self?.gotTime()
                    mine.wait()
                }
            }
        }

        private func gotTime() { locked { pausesAtEnd = true } }

        /// Já na primeira chamada = o iPhone não deu tempo nenhum.
        private func timeIsUp() {
            if locked({ pausesAtEnd }) { pause() }
            letSleep()
        }

        func letSleep() {
            let mine: DispatchSemaphore? = locked {
                defer { hold = nil }
                return hold
            }
            mine?.signal()
        }

        /// Só os arquivos da última cópia que deu certo ficam no disco (ela pode ainda ser colada).
        func cleanUp(copied: Bool) {
            if copied { dropOthers() } else { try? FileManager.default.removeItem(at: folder) }
        }

        /// Apaga as pastas dos outros envios. `age`: só as que têm mais que isso, em segundos.
        private func dropOthers(olderThan age: TimeInterval = 0) {
            let all = (try? FileManager.default.contentsOfDirectory(at: Job.root, includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
            for old in all where old.lastPathComponent != folder.lastPathComponent {
                let date = (try? old.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast
                if -date.timeIntervalSinceNow >= age { try? FileManager.default.removeItem(at: old) }
            }
        }

        private static var swept = false

        /// O que sobrou de um envio que o iPhone fechou no meio, noutro dia (uma vez por processo).
        func sweep() {
            if Job.swept { return }
            Job.swept = true
            KeyconSmartVideo.dropLooseParts()
            DispatchQueue.global(qos: .utility).async { self.dropOthers(olderThan: 24 * 60 * 60) }
        }

        /// Os `bytes` que este download vai receber cabem no iPhone, junto do que ainda falta chegar dos
        /// outros do envio, com folga (e com a versão otimizada, se for vídeo)? Com pouco espaço, a
        /// cópia anterior e os vídeos que esperam outra tentativa dão lugar a este.
        func hasSpace(for bytes: Int64, of task: URLSessionTask, optimizing: Bool) -> Bool {
            let others = locked { downloads }.map { $0.task }
                // Suspenso: o iPhone para um download por um instante quando o disco não acompanha
                .filter { $0 !== task && ($0.state == .running || $0.state == .suspended) }
            let needed = others.reduce(bytes) { $0 + max(0, $1.countOfBytesExpectedToReceive - $1.countOfBytesReceived) }
            let margin: Int64 = 100 * 1024 * 1024
            let extra = optimizing ? KeyconSmartVideo.pasteLimitBytes() + margin : min(bytes, margin)
            if Job.freeSpace() >= needed + extra { return true }
            dropOthers()
            KeyconSmartVideo.dropKeptSources()
            // O tipo ainda não se sabe: uma foto cabe com bem menos
            return Job.freeSpace() >= needed + min(bytes, margin)
        }

        private static func freeSpace() -> Int64 {
            // Um URL novo a cada vez: ele guarda o valor que já leu
            let temp = URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
            let free = (try? temp.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]))?
                .volumeAvailableCapacityForImportantUsage ?? 0
            // Sem a medida, tenta assim mesmo
            return free > 0 ? free : .max
        }

        private static var root: URL {
            FileManager.default.temporaryDirectory.appendingPathComponent("keycon-paste", isDirectory: true)
        }
    }

    /// O andamento de todos os arquivos juntos. O download pesa pelos bytes (um vídeo vale mais que
    /// dez fotos), e o preparo conta só os vídeos que passam por ele.
    private final class Meter {
        private let report: Progress?
        private let lock = NSLock()
        private var downloading: Set<Int>
        private var bytes: [Int: (received: Int64, expected: Int64)] = [:]
        private var optimized: [Int: Double] = [:]
        private var last = (phase: "", fraction: -1.0)
        private var lastBytes = Date.distantPast

        init(count: Int, report: Progress?) {
            self.report = report
            downloading = Set(0..<count)
        }

        func downloaded(_ index: Int, _ received: Int64, of expected: Int64) {
            update {
                lastBytes = Date()
                bytes[index] = (received: received, expected: expected)
            }
        }

        /// Algum arquivo deste envio recebeu dados no último minuto
        var isMoving: Bool {
            lock.lock()
            defer { lock.unlock() }
            return -lastBytes.timeIntervalSinceNow < 60
        }

        func optimizing(_ index: Int, _ fraction: Double) {
            update {
                downloading.remove(index)
                optimized[index] = fraction
            }
        }

        /// Terminou (ou falhou): não espera mais por este
        func done(_ index: Int) {
            update {
                downloading.remove(index)
                if optimized[index] != nil { optimized[index] = 1 }
            }
        }

        private func update(_ change: () -> Void) {
            lock.lock()
            change()
            let now = current()
            let changed = now.phase != last.phase || abs(now.fraction - last.fraction) >= 0.01
            if changed { last = now }
            lock.unlock()
            // Sem fase: só fotos que já baixaram, ou um download que ainda não disse o tamanho
            if changed, !now.phase.isEmpty { report?(now.phase, now.fraction) }
        }

        private func current() -> (phase: String, fraction: Double) {
            if downloading.isEmpty {
                guard !optimized.isEmpty else { return (phase: "", fraction: 0) }
                return (phase: "optimize", fraction: optimized.values.reduce(0, +) / Double(optimized.count))
            }
            let expected = bytes.values.reduce(Int64(0)) { $0 + $1.expected }
            guard expected > 0 else { return (phase: "", fraction: 0) }
            let received = bytes.values.reduce(Int64(0)) { $0 + $1.received }
            return (phase: "download", fraction: min(1, Double(received) / Double(expected)))
        }
    }

    /// O envio em andamento (na fila principal).
    private static var current: Job?

    /// Existe enquanto há um envio. Sobrou no disco = o iPhone fechou o teclado no meio dele.
    private static var sendingFile: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("keycon-sending")
    }

    /// O iPhone fechou o teclado no meio de um envio, na última hora? (responde uma vez só)
    static func takeStopped() -> Bool {
        guard current == nil else { return false }
        let date = (try? sendingFile.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate
        try? FileManager.default.removeItem(at: sendingFile)
        guard let date = date else { return false }
        return -date.timeIntervalSinceNow < 60 * 60
    }

    /// Botão Cancelar: para os downloads e a preparação do vídeo.
    static func cancel() {
        current?.stop(byPerson: true, keep: false)
    }

    /// Baixa os arquivos e põe todos na área de transferência (um item por arquivo).
    /// `original`: os bytes como estão, sem otimizar ("como arquivo"). Deu certo com `true` =
    /// algum passou do tamanho seguro para colar, e o Colar pode não aparecer na conversa.
    /// `together`: com vários arquivos que não são só fotos, abre a folha em vez de copiar.
    static func copy(_ urls: [String], original: Bool = false, together: Together? = nil, progress: Progress? = nil,
                     completion: @escaping (Result<Bool, CopyError>) -> Void) {
        let parsed = urls.compactMap { URL(string: $0) }
        guard !parsed.isEmpty, parsed.count == urls.count else {
            completion(.failure(CopyError(reason: Failure.badUrl, index: nil)))
            return
        }
        // Com um arquivo só, não precisa dizer qual falhou
        let several = parsed.count > 1
        // A pessoa acabou de tocar no teclado: ele está na tela, digam o que disserem os avisos do iPhone
        _ = followHost
        hostIsAway = false
        isOnScreen = true

        let job = Job(parsed, original: original, together: together)
        current = job
        try? Data().write(to: sendingFile)
        job.sweep()
        job.stayAwake()
        let meter = Meter(count: parsed.count, report: progress)
        var entries = [Entry?](repeating: nil, count: parsed.count)
        var failure: CopyError?
        let lock = NSLock()
        let group = DispatchGroup()

        var next = 0
        func startNext() {
            lock.lock()
            let index = next
            next += 1
            lock.unlock()
            guard index < parsed.count else { return }
            let turn = Turn(next: startNext)
            obtain(Item(index: index, url: parsed[index], original: original, job: job, meter: meter, turn: turn)) { result in
                var first = false
                lock.lock()
                switch result {
                case .success(let entry): entries[index] = entry
                case .failure(let error):
                    first = failure == nil
                    if first { failure = CopyError(reason: error, index: several ? index : nil) }
                }
                lock.unlock()
                meter.done(index)
                // Um falhou: o envio não vai sair, então os outros param
                if first { job.stop(keep: !isFull(result)) }
                turn.end()
                group.leave()
            }
        }
        parsed.forEach { _ in group.enter() }
        for _ in 0..<min(maxDownloads, parsed.count) { startNext() }

        group.notify(queue: .main) {
            finish(job, entries.compactMap { $0 }, failure: failure, completion: completion)
        }
    }

    /// Fim do envio: copia o que ficou pronto. Com outro app na frente ou a tela apagada, o iPhone
    /// recusa a cópia: tenta de novo quando o teclado volta.
    private static func finish(_ job: Job, _ entries: [Entry], failure: CopyError?, tries: Int = 0,
                               completion: @escaping (Result<Bool, CopyError>) -> Void) {
        let result: Result<Bool, CopyError>
        if job.isCancelled {
            result = .failure(CopyError(reason: Failure.cancelled, index: nil))
        } else if let failure = failure {
            result = .failure(failure)
        } else if let together = job.together, entries.contains(where: { !$0.isImage }) {
            // Fora da tela a folha não abre: espera o teclado voltar
            if !isActive, tries <= maxCopyTries {
                job.wait(1) { finish(job, entries, failure: nil, tries: tries + 1, completion: completion) }
                return
            }
            open(entries, job, together, completion: completion)
            return
        } else {
            // Depois da última cópia, uma volta só para conferir se ela entrou
            let copies = tries <= maxCopyTries
            result = tries > 0 && entered(entries) ? .success(isLarge(entries))
                : copies ? write(entries) : .failure(CopyError(reason: Failure.pasteboard, index: nil))
            if case .failure = result, copies {
                job.letSleep()
                job.wait(min(8, pow(2, Double(tries)))) { finish(job, entries, failure: nil, tries: tries + 1, completion: completion) }
                return
            }
        }
        if current === job {
            current = nil
            try? FileManager.default.removeItem(at: sendingFile)
        }
        if case .success = result { job.cleanUp(copied: true) } else { job.cleanUp(copied: false) }
        job.letSleep()
        completion(result)
    }

    /// Todos juntos na folha do iPhone, na ordem escolhida e com o nome de cada um.
    private static func open(_ entries: [Entry], _ job: Job, _ together: Together,
                             completion: @escaping (Result<Bool, CopyError>) -> Void) {
        let end: (Error?) -> Void = { error in
            if current === job {
                current = nil
                try? FileManager.default.removeItem(at: sendingFile)
            }
            job.cleanUp(copied: error == nil)
            job.letSleep()
            completion(error.map { .failure(CopyError(reason: $0, index: nil)) } ?? .success(false))
        }
        do {
            let files = try entries.enumerated().map { index, entry -> URL in
                let folder = job.folder.appendingPathComponent("juntos-\(index)", isDirectory: true)
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                let name = fileName(index < together.names.count ? together.names[index] : "", or: "\(index + 1)")
                switch entry {
                case .data(let item, _):
                    let type = item[UTType.jpeg.identifier] != nil ? UTType.jpeg.identifier : item.keys.first ?? ""
                    guard let data = item[type] as? Data else { throw Failure.unsupported }
                    let target = folder.appendingPathComponent(name).appendingPathExtension(UTType(type)?.preferredFilenameExtension ?? "jpg")
                    try data.write(to: target)
                    return target
                case .file(let url, _, _):
                    let target = folder.appendingPathComponent(name).appendingPathExtension(url.pathExtension)
                    // Outro nome para o mesmo arquivo: não ocupa espaço
                    if (try? FileManager.default.linkItem(at: url, to: target)) == nil {
                        try FileManager.default.copyItem(at: url, to: target)
                    }
                    return target
                }
            }
            together.open(files, end)
        } catch let error as NSError where error.code == NSFileWriteOutOfSpaceError {
            end(Failure.noSpace)
        } catch {
            end((error as? Failure) ?? Failure.share)
        }
    }

    /// O nome que a pessoa deu, sem o que não pode num nome de arquivo.
    static func fileName(_ name: String, or fallback: String) -> String {
        let bad = CharacterSet(charactersIn: "/\\:*?\"<>|").union(.newlines).union(.controlCharacters)
        let clean = String(name.components(separatedBy: bad).joined(separator: " ")
            .trimmingCharacters(in: CharacterSet(charactersIn: ". ")).prefix(60))
        return clean.isEmpty ? fallback : clean
    }

    // MARK: - Área de transferência

    /// O contador do iPhone antes da última cópia: ele muda quando ela entra. 0 = o iPhone nem deixou ler
    /// (teclado fora da tela), e quem está lá é a cópia de um envio anterior.
    private static var countBefore = 0

    /// A cópia anterior entrou depois da resposta? A partir do iOS 27 o iPhone pode responder antes de
    /// terminar de guardar um arquivo grande. O tipo diz se é a nossa, e não algo que a pessoa copiou.
    private static func entered(_ entries: [Entry]) -> Bool {
        let board = UIPasteboard.general
        guard countBefore > 0, board.changeCount != countBefore, board.numberOfItems == entries.count,
              entries.allSatisfy({ board.contains(pasteboardTypes: $0.types, inItemSet: nil) }) else { return false }
        KeyconSmartVideo.report(["step": "copy", "late": true, "count": entries.count, "size": size(of: entries), "ok": true])
        return true
    }

    private static func size(of entries: [Entry]) -> Int { entries.reduce(0) { $0 + $1.bytes } }

    /// Algum passou do tamanho seguro para colar?
    private static func isLarge(_ entries: [Entry]) -> Bool {
        let limit = KeyconSmartVideo.pasteLimitBytes()
        return entries.contains { Int64($0.bytes) > limit }
    }

    /**
     * Na memória quando cabe com folga; por arquivo quando é grande. O ajuste "Modo de
     * cópia" (Configurações do teclado) força um dos dois, para comparar nos testes.
     */
    private static func write(_ entries: [Entry]) -> Result<Bool, CopyError> {
        let board = UIPasteboard.general
        countBefore = board.changeCount
        let total = size(of: entries)
        // Quanto ainda cabe antes de o iPhone fechar o teclado. Metade é a folga: ao entregar o
        // conteúdo, o iPhone faz cópias dele
        #if targetEnvironment(simulator)
        let available = 1024 * 1024 * 1024  // o simulador não diz, e lá não há limite
        #else
        let available = Int(os_proc_available_memory())
        #endif
        let fits = total <= maxInMemoryBytes && total <= available / 2
        let mode = KeyconSmartVideo.copyMode()

        // Um original acima do limite não cabe na memória do teclado: nem com o modo escolhido
        let inMemory = (mode == "data" && !isLarge(entries)) || (mode == "auto" && fits)

        // Só neste iPhone: sem mandar dezenas de MB para o Mac e o iPad (Área de Transferência
        // Universal), o que atrasava o "Colar"
        if inMemory {
            var items: [[String: Any]] = []
            for entry in entries {
                switch entry {
                case .data(let item, _):
                    items.append(item)
                case .file(let url, let type, _):
                    // Lido direto do disco (mapeado), sem ocupar a memória da extensão
                    guard let data = try? Data(contentsOf: url, options: .alwaysMapped) else {
                        KeyconSmartVideo.report(["step": "copy", "mode": "data", "count": entries.count, "size": total, "ok": false])
                        return .failure(CopyError(reason: Failure.pasteboard, index: nil))
                    }
                    items.append([type: data])
                }
            }
            board.setItems(items, options: [.localOnly: true])
        } else {
            let start = Date()
            board.setItemProviders(entries.map { provider(for: $0, since: start) }, localOnly: true, expirationDate: nil)
        }
        // O iPhone guardou mesmo? (sem isso, a pessoa procuraria um "Colar" que não vem)
        let copied = board.changeCount != countBefore && board.numberOfItems == entries.count
        // Nem deixou ler: a cópia foi recusada, e não há o que conferir depois (`entered`)
        if board.changeCount == 0 { countBefore = 0 }
        KeyconSmartVideo.report([
            "step": "copy", "mode": inMemory ? "data" : "file", "count": entries.count, "size": total,
            "freeMB": available / 1_048_576, "ok": copied,
        ])
        return copied ? .success(isLarge(entries)) : .failure(CopyError(reason: Failure.pasteboard, index: nil))
    }

    /// Entrega o arquivo direto do disco, quando o iPhone pede. Quando ele pede (ao copiar ou só ao
    /// colar) a Apple não diz: o relatório dos testes anota ("served").
    private static func provider(for entry: Entry, since start: Date) -> NSItemProvider {
        let provider = NSItemProvider()
        switch entry {
        case .data(let item, _):
            // O original antes do JPEG: o app da conversa costuma pegar o primeiro tipo que aceita
            let types = item.keys.sorted { $0 != UTType.jpeg.identifier && $1 == UTType.jpeg.identifier }
            for type in types {
                guard let data = item[type] as? Data else { continue }
                provider.registerDataRepresentation(forTypeIdentifier: type, visibility: .all) { done in
                    done(data, nil)
                    return nil
                }
            }
        case .file(let url, let type, _):
            provider.registerFileRepresentation(forTypeIdentifier: type, fileOptions: [], visibility: .all) { done in
                done(url, false, nil)
                KeyconSmartVideo.report([
                    "step": "served", "size": entry.bytes, "seconds": (Date().timeIntervalSince(start) * 10).rounded() / 10,
                    "ok": FileManager.default.fileExists(atPath: url.path),
                ])
                return nil
            }
        }
        return provider
    }

    // MARK: - Um arquivo

    /**
     * Um arquivo, pelo caminho mais curto: o vídeo já pronto (pelo app ou num envio anterior), o
     * vídeo já baixado, ou a nuvem. Se o iPhone parar tudo no meio (tela apagada, outro app na
     * frente), espera o teclado voltar e continua de onde parou, sem a pessoa tocar de novo.
     */
    private static func obtain(_ item: Item, tries: Int = 0, completion: @escaping (Result<Entry, Error>) -> Void) {
        // O envio parou enquanto este esperava a vez
        guard !item.job.isStopped else {
            completion(.failure(Failure.cancelled))
            return
        }
        let done: (Result<Entry, Error>) -> Void = { result in
            guard case .failure(let error) = result, isPause(error), tries < maxTries, !item.job.isStopped else {
                completion(result)
                return
            }
            item.job.wait(min(8, pow(2, Double(tries)))) {
                item.job.stayAwake()
                obtain(item, tries: tries + 1, completion: completion)
            }
        }
        if !item.original {
            if let ready = KeyconSmartVideo.readyFile(for: item.url) {
                done(.success(videoEntry(ready, item.job)))
                return
            }
            if let source = KeyconSmartVideo.keptSource(for: item.url) {
                item.turn.end()
                prepareVideo(source, item, completion: done)
                return
            }
        }
        download(item, tries: tries, completion: done)
    }

    /// Parou por causa do iPhone ou da conexão, não do arquivo: vale continuar.
    private static func isPause(_ error: Error) -> Bool {
        (error as? Failure) == .dropped || KeyconVideoIsError(error, .interrupted)
    }

    /// Falta espaço no iPhone: guardar o que já baixou só atrapalharia a próxima tentativa.
    private static func isFull(_ result: Result<Entry, Error>) -> Bool {
        guard case .failure(let error) = result else { return false }
        return (error as? Failure) == .noSpace || KeyconVideoIsError(error, .noSpace)
    }

    /// O que acompanha um download.
    private final class Watch {
        var observer: NSKeyValueObservation?
        var checked = false
        /// Parado por nós antes do fim, e por quê
        var stopped: Failure?
    }

    /// Baixa para o disco (nunca para a memória), com o andamento, continuando de onde parou.
    private static func download(_ item: Item, tries: Int, completion: @escaping (Result<Entry, Error>) -> Void) {
        let watch = Watch()
        let part = KeyconSmartVideo.takePart(for: item.url)
        let finished: (URL?, URLResponse?, Error?) -> Void = { location, response, error in
            watch.observer?.invalidate()
            watch.observer = nil
            if let stopped = watch.stopped {
                completion(.failure(stopped))
                return
            }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 200
            guard error == nil, (200..<300).contains(status), let location = location else {
                let reason = error as NSError?
                let fresh = reason?.userInfo[NSURLSessionDownloadTaskResumeData] as? Data
                let why = failure(reason, tries: tries, started: part != nil || fresh != nil || item.meter.isMoving)
                if why != .noSpace, part != nil, fresh == nil, !KeyconSmartVideo.connectionFell(error), !item.job.isStopped {
                    // A parte guardada não serve mais (o link dela venceu, ou o iPhone limpou os
                    // temporários): recomeça do zero, com o link de agora
                    KeyconSmartVideo.dropPart(part)
                    download(item, tries: tries, completion: completion)
                    return
                }
                if why == .noSpace {
                    // O que já baixou só atrapalharia a próxima tentativa
                    KeyconSmartVideo.dropPart(fresh ?? part)
                } else if reason?.code != NSURLErrorCancelled {
                    // Parado por nós (cancelled): quem parou já guardou a parte dele, ou a pessoa desistiu
                    KeyconSmartVideo.keepPart(fresh ?? part, for: item.url)
                    item.job.dropIfGivenUp()
                }
                completion(.failure(why))
                return
            }
            // O arquivo baixado some quando esta função termina: fica na pasta do envio
            let kept = item.job.folder.appendingPathComponent(UUID().uuidString)
            guard (try? FileManager.default.moveItem(at: location, to: kept)) != nil else {
                completion(.failure(Failure.download))
                return
            }
            item.turn.end()
            entry(from: kept, response: response, item, completion: completion)
        }
        let task: URLSessionDownloadTask
        if let part = part {
            task = URLSession.shared.downloadTask(withResumeData: part, completionHandler: finished)
        } else {
            var request = URLRequest(url: item.url)
            // Sites e CDNs escolhem o formato pelo Accept: sem ele, mandam WebP/AVIF, que não colam
            request.setValue("image/jpeg,image/png,image/gif;q=0.9,video/*;q=0.9,audio/*;q=0.9,*/*;q=0.8", forHTTPHeaderField: "Accept")
            task = URLSession.shared.downloadTask(with: request, completionHandler: finished)
        }
        watch.observer = task.observe(\.countOfBytesReceived) { task, _ in
            let expected = task.countOfBytesExpectedToReceive
            guard expected > 0 else { return }
            if !watch.checked {
                watch.checked = true
                // Não cabe: avisa já, em vez de baixar por minutos e falhar no fim. A resposta diz quanto
                // vai chegar: ao continuar um download, só o que falta
                let coming = task.response?.expectedContentLength ?? expected
                if item.original, expected > maxFileBytes {
                    watch.stopped = .tooBig
                } else if !item.job.hasSpace(for: coming, of: task, optimizing: !item.original) {
                    watch.stopped = .noSpace
                }
                if watch.stopped != nil {
                    KeyconSmartVideo.discard(task)
                    return
                }
                // Ao continuar, a parte guardada já entrou no recebido, mas ainda não no total: a
                // porcentagem daria um pulo para a frente
                if part != nil { return }
            }
            item.meter.downloaded(item.index, task.countOfBytesReceived, of: expected)
        }
        task.resume()
        item.job.add(task, url: item.url)
    }

    /// `started`: uma parte do arquivo já tinha chegado, ou os outros do envio estão chegando (este
    /// esperava na fila do iPhone).
    private static func failure(_ reason: NSError?, tries: Int, started: Bool) -> Failure {
        if KeyconVideoDiskIsFull(reason) { return .noSpace }
        let code = reason?.code ?? 0
        // Cancelled: parado por nós (`pause`)
        if [NSURLErrorNetworkConnectionLost, NSURLErrorCancelled].contains(code) { return .dropped }
        // Um minuto sem resposta: só vale insistir se o arquivo já estava chegando
        if code == NSURLErrorTimedOut { return started ? .dropped : .download }
        // Quando o teclado volta, a internet ainda pode demorar um instante
        if code == NSURLErrorNotConnectedToInternet, tries > 0 { return .dropped }
        return .download
    }

    /// Do arquivo baixado ao que vai para a área de transferência.
    private static func entry(from file: URL, response: URLResponse?, _ item: Item,
                              completion: @escaping (Result<Entry, Error>) -> Void) {
        let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int) ?? 0
        guard size > 0, let data = try? Data(contentsOf: file, options: .alwaysMapped) else {
            completion(.failure(Failure.download))
            return
        }
        let declared = utType(mime: response?.mimeType, url: item.url)
        guard let type = detectType(data.prefix(16), declared: declared) else {
            completion(.failure(Failure.unsupported))
            return
        }
        if type.conforms(to: .image) {
            // Cancelado enquanto este terminava de baixar: nem converte
            guard !item.job.isStopped else {
                completion(.failure(Failure.cancelled))
                return
            }
            completion(imageItem(data: data, file: file, type: type, original: item.original).map { Entry.data($0.0, bytes: $0.1) })
            return
        }

        // Com a extensão do tipo: o iPhone reconhece o vídeo pelo nome do arquivo
        var named = file
        if let ext = type.preferredFilenameExtension {
            let renamed = file.appendingPathExtension(ext)
            if (try? FileManager.default.moveItem(at: file, to: renamed)) != nil { named = renamed }
        }
        // Áudio copiado: o WhatsApp não cola som, então ele vai dentro de um vídeo leve, com uma capa.
        // Sozinho (AudioShare) ou junto de outros arquivos (Together), o áudio vai como áudio
        if type.conforms(to: .audio), !item.original, item.job.together == nil {
            prepareVideo(named, item, completion: completion)
            return
        }
        // Um áudio MPEG-4 pode contar também como vídeo para a Apple
        // Mesmo no "como arquivo", um vídeo acima do limite ganha a versão menor: nada maior sai do teclado
        if type.conforms(to: .movie), !type.conforms(to: .audio),
           !item.original || Int64(size) > KeyconSmartVideo.pasteLimitBytes() {
            prepareVideo(named, item, completion: completion)
            return
        }
        guard Int64(size) <= maxFileBytes else {
            completion(.failure(Failure.tooBig))
            return
        }
        completion(.success(.file(named, type: type.identifier, bytes: size)))
    }

    /// Vídeo baixado: vai como está se já serve; senão, ganha a versão menor. Acima do limite
    /// não vai nunca: se não deu para reduzir agora, a pessoa vê o motivo e toca de novo.
    private static func prepareVideo(_ file: URL, _ item: Item, completion: @escaping (Result<Entry, Error>) -> Void) {
        item.meter.optimizing(item.index, 0)
        KeyconSmartVideo.prepare(file: file, remote: item.url, consume: true, lowMemory: true,
                                 progress: { item.meter.optimizing(item.index, $0) }) { ready, _, error in
            if let ready = ready {
                let entry = videoEntry(ready, item.job)
                completion(Int64(entry.bytes) <= KeyconSmartVideo.pasteLimitBytes() ? .success(entry) : .failure(Failure.tooBig))
            } else {
                completion(.failure(error ?? Failure.unsupported))
            }
        }
        // O envio parou bem quando este terminava de baixar: para também a preparação que acabou de entrar
        if item.job.isStopped { item.job.stop(keep: true) }
    }

    /// Vídeo que vai ser colado (KeyconSmartVideo): o tipo vem da extensão. Ele ganha um segundo nome na
    /// pasta do envio: o primeiro pode sair do disco (faltou espaço, o app fez uma versão melhor) antes
    /// de a pessoa colar.
    private static func videoEntry(_ file: URL, _ job: Job) -> Entry {
        let mine = job.folder.appendingPathComponent(UUID().uuidString).appendingPathExtension(file.pathExtension)
        let linked = (try? FileManager.default.linkItem(at: file, to: mine)) != nil
        let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int) ?? 0
        let type = UTType(filenameExtension: file.pathExtension.lowercased()) ?? .mpeg4Movie
        return .file(linked ? mine : file, type: type.identifier, bytes: size)
    }

    /**
     * Foto: JPEG, PNG e GIF vão como estão (todo app de conversa cola). HEIC, WebP,
     * AVIF e outros vão em JPEG (no "como arquivo", o original vai junto: quem aceita,
     * cola o original).
     */
    private static func imageItem(data: Data, file: URL, type: UTType, original: Bool) -> Result<([String: Any], Int), Error> {
        if type == .jpeg || type == .png || type == .gif {
            return .success(([type.identifier: data], data.count))
        }
        guard let jpeg = jpegCopy(of: file) else {
            // O iPhone não abre esta foto: não cola em lugar nenhum, então nem copia
            // (nunca vai um arquivo que o app da conversa não aceita)
            return .failure(Failure.unsupported)
        }
        var item: [String: Any] = [UTType.jpeg.identifier: jpeg]
        var bytes = jpeg.count
        if original {
            item[type.identifier] = data
            bytes += data.count
        }
        return .success((item, bytes))
    }

    /// A foto em JPEG, reduzida pelo ImageIO (não abre a foto inteira na memória).
    private static func jpegCopy(of file: URL) -> Data? {
        guard let source = CGImageSourceCreateWithURL(file as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary) else {
            return nil
        }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: maxImagePixels,
        ]
        // No disco, e lido de lá: várias fotos juntas não enchem a memória do teclado
        let out = file.appendingPathExtension("jpg")
        let saved: Bool = autoreleasepool {
            guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
                  let destination = CGImageDestinationCreateWithURL(out as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else {
                return false
            }
            CGImageDestinationAddImage(destination, image, [kCGImageDestinationLossyCompressionQuality: 0.88] as CFDictionary)
            return CGImageDestinationFinalize(destination)
        }
        guard saved else { return nil }
        return try? Data(contentsOf: out, options: .alwaysMapped)
    }

    // MARK: - Tipo do arquivo

    /**
     * O tipo pelo conteúdo (primeiros bytes); sem reconhecer, o que o servidor ou o nome
     * dizem. nil = um formato que nenhum app de conversa cola (WebM, Ogg/Opus, desconhecido).
     */
    static func detectType(_ head: Data, declared: UTType) -> UTType? {
        let b = [UInt8](head)
        func has(_ text: String, at offset: Int) -> Bool {
            let bytes = Array(text.utf8)
            return b.count >= offset + bytes.count && Array(b[offset..<(offset + bytes.count)]) == bytes
        }
        if b.count >= 3, b[0] == 0xFF, b[1] == 0xD8, b[2] == 0xFF { return .jpeg }
        if b.count >= 4, b[0] == 0x89, has("PNG", at: 1) { return .png }
        if has("GIF8", at: 0) { return .gif }
        if has("RIFF", at: 0), has("WEBP", at: 8) { return .webP }
        if has("RIFF", at: 0), has("WAVE", at: 8) { return .wav }
        if has("%PDF", at: 0) { return .pdf }
        if has("BM", at: 0), b.count >= 10, b[6...9].allSatisfy({ $0 == 0 }) { return .bmp }
        if b.count >= 4, (b[0] == 0x49 && b[1] == 0x49 && b[2] == 0x2A && b[3] == 0x00) || (b[0] == 0x4D && b[1] == 0x4D && b[2] == 0x00 && b[3] == 0x2A) {
            return .tiff
        }
        if has("ID3", at: 0) { return .mp3 }
        // Gravado no navegador (WebM) ou Ogg/Opus: o iPhone não cola nem converte
        if has("OggS", at: 0) { return nil }
        if b.count >= 4, b[0] == 0x1A, b[1] == 0x45, b[2] == 0xDF, b[3] == 0xA3 { return nil }
        if b.count >= 2, b[0] == 0xFF {
            if b[1] & 0xF6 == 0xF0 { return UTType("public.aac-audio") ?? .audio }
            if b[1] & 0xE0 == 0xE0 { return .mp3 }
        }
        // MP4, MOV, M4A, HEIC, AVIF: "ftyp" e a marca do formato
        if has("ftyp", at: 4), b.count >= 12 {
            let brand = String(bytes: b[8..<12], encoding: .ascii) ?? ""
            switch brand {
            case "heic", "heix", "heim", "heis", "hevc", "hevx": return .heic
            case "mif1", "msf1": return .heif
            case "avif", "avis": return UTType("public.avif") ?? .image
            case "M4A ", "M4B ": return m4a
            case "qt  ": return .quickTimeMovie
            case "M4V ", "M4VH", "M4VP": return UTType("com.apple.m4v-video") ?? .mpeg4Movie
            default:
                // Marca genérica (isom, mp42...): vale o que o servidor disse; sem dizer, vídeo
                if declared.conforms(to: .audio) { return m4a }
                if declared.conforms(to: .movie) { return declared }
                return .mpeg4Movie
            }
        }
        // MOV antigo (de câmera), sem "ftyp": começa direto pelos blocos do vídeo
        if ["moov", "mdat", "wide", "free", "skip"].contains(where: { has($0, at: 4) }) {
            return declared.conforms(to: .movie) ? declared : .quickTimeMovie
        }
        // Não reconheceu pelo conteúdo: só documento que o iPhone conhece (Word, Excel,
        // texto...). Áudio, vídeo ou foto que não reconheceu (AMR, FLAC, MKV, AVI, SVG...):
        // nenhum app de conversa cola, então nem copia
        if declared.isDynamic || declared == .data { return nil }
        if declared.conforms(to: .audiovisualContent) || declared.conforms(to: .image) { return nil }
        return declared
    }

    static func utType(mime: String?, url: URL) -> UTType {
        if let mime = mime?.lowercased(), mime != "application/octet-stream", mime != "binary/octet-stream",
           let type = UTType(mimeType: mime), !type.isDynamic {
            return type
        }
        if let type = UTType(filenameExtension: url.pathExtension.lowercased()), !type.isDynamic { return type }
        return .data
    }
}
