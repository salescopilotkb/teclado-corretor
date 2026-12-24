import AVFoundation
import VideoToolbox

/// Os vídeos do teste, feitos no próprio aparelho: vão pesados como os da câmera, sem precisar subir nada.
enum Videos {
    struct Receita {
        let nome: String
        let largura: Int, altura: Int, quadros: Int, segundos: Int, bits: Int
        /// HDR em 10 bits, em pé: como o iPhone filma quando a pessoa não muda nada
        var hdr = false
        var hevc = false
    }

    #if targetEnvironment(simulator)
    /// O simulador só confere o caminho do robô: vídeos pequenos, engordados com um bloco vazio
    static let receitas = [
        Receita(nome: "hd.mp4", largura: 640, altura: 360, quadros: 30, segundos: 6, bits: 1_500_000),
        Receita(nome: "hdr.mov", largura: 640, altura: 360, quadros: 30, segundos: 4, bits: 1_500_000),
        Receita(nome: "4k.mov", largura: 960, altura: 540, quadros: 30, segundos: 4, bits: 1_500_000),
    ]
    #else
    static let receitas = [
        Receita(nome: "hd.mp4", largura: 1920, altura: 1080, quadros: 30, segundos: 20, bits: 18_000_000),
        Receita(nome: "hdr.mov", largura: 1920, altura: 1080, quadros: 30, segundos: 30, bits: 12_000_000, hdr: true, hevc: true),
        Receita(nome: "4k.mov", largura: 3840, altura: 2160, quadros: 30, segundos: 20, bits: 25_000_000, hevc: true),
    ]
    #endif
    static let minimoMB = 30, voltas = 8

    static func arquivo(_ nome: String) -> String { ["hdr", "4k"].contains(nome) ? nome + ".mov" : nome + ".mp4" }

    enum Erro: Error { case parou(String) }

    /// Faz todos. `conta` = o que dizer na tela e no registro.
    static func faz(em pasta: URL, conta: (String) -> Void) {
        for receita in receitas {
            let inicio = Date(), destino = pasta.appendingPathComponent(receita.nome)
            do {
                try grava(receita, em: destino)
                try engorda(destino)
            } catch {
                conta("vídeo \(receita.nome): FALHOU \(error)")
                continue
            }
            conta("vídeo \(receita.nome): \(descreve(destino)), feito em \(Int(Date().timeIntervalSince(inicio))) s")
        }
        let longo = pasta.appendingPathComponent("longo.mp4")
        if let erro = repete(pasta.appendingPathComponent("hd.mp4"), em: longo) {
            conta("vídeo longo.mp4: FALHOU \(erro)")
        } else {
            try? engorda(longo)
            conta("vídeo longo.mp4: \(descreve(longo))")
        }
    }

    static func descreve(_ arquivo: URL) -> String {
        let bytes = (try? FileManager.default.attributesOfItem(atPath: arquivo.path)[.size] as? Int) ?? 0
        let filme = AVURLAsset(url: arquivo)
        let imagem = filme.tracks(withMediaType: .video).first
        let lados = imagem.map { faixa -> String in
            let visto = faixa.naturalSize.applying(faixa.preferredTransform)
            return "\(Int(abs(visto.width)))x\(Int(abs(visto.height)))"
        } ?? "sem imagem"
        return String(format: "%.1f MB %@ %.1f s som=%d", Double(bytes) / 1_048_576, lados, filme.duration.seconds, filme.tracks(withMediaType: .audio).count)
    }

    private static func grava(_ receita: Receita, em destino: URL) throws {
        try? FileManager.default.removeItem(at: destino)
        let gravador = try AVAssetWriter(outputURL: destino, fileType: destino.pathExtension == "mov" ? .mov : .mp4)
        let codec: AVVideoCodecType = receita.hevc ? .hevc : .h264
        var compressao: [String: Any] = [AVVideoAverageBitRateKey: receita.bits, AVVideoMaxKeyFrameIntervalDurationKey: 2]
        if receita.hdr { compressao[AVVideoProfileLevelKey] = kVTProfileLevel_HEVC_Main10_AutoLevel as String }
        var ajustes: [String: Any] = [
            AVVideoCodecKey: codec, AVVideoWidthKey: receita.largura, AVVideoHeightKey: receita.altura,
            AVVideoCompressionPropertiesKey: compressao,
        ]
        if receita.hdr {
            ajustes[AVVideoColorPropertiesKey] = [
                AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_2020,
                AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_2100_HLG,
                AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_2020,
            ]
        }
        let imagem = AVAssetWriterInput(mediaType: .video, outputSettings: ajustes)
        imagem.transform = receita.nome.hasPrefix("hdr") ? CGAffineTransform(a: 0, b: 1, c: -1, d: 0, tx: CGFloat(receita.altura), ty: 0) : .identity
        let formato = receita.hdr ? kCVPixelFormatType_420YpCbCr10BiPlanarVideoRange : kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange
        let quadros = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: imagem, sourcePixelBufferAttributes: [
            kCVPixelBufferPixelFormatTypeKey as String: formato, kCVPixelBufferWidthKey as String: receita.largura,
            kCVPixelBufferHeightKey as String: receita.altura, kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any](),
        ])
        let som = AVAssetWriterInput(mediaType: .audio, outputSettings: [
            AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 64000,
        ])
        gravador.add(imagem)
        gravador.add(som)
        guard gravador.startWriting() else { throw gravador.error ?? Erro.parou("não começou") }
        gravador.startSession(atSourceTime: .zero)
        func espera(_ entrada: AVAssetWriterInput) throws {
            let limite = Date().addingTimeInterval(20)
            while !entrada.isReadyForMoreMediaData {
                guard gravador.status == .writing, Date() < limite else { throw gravador.error ?? Erro.parou("travou") }
                usleep(1000)
            }
        }
        // Ruído fraco, que muda a cada quadro: pesa como uma cena com detalhe. Em 10 bits, o byte alto manda
        var ruido = [UInt8](repeating: 0, count: 4 << 20)
        arc4random_buf(&ruido, ruido.count)
        for i in ruido.indices where !receita.hdr || i % 2 == 1 { ruido[i] = 104 + ruido[i] % 48 }
        let porSom = 4410
        var amostras = 0
        for n in 0..<(receita.quadros * receita.segundos) {
            try autoreleasepool {
                while amostras <= n * 44100 / receita.quadros {
                    try espera(som)
                    guard let pedaco = tom(amostras, porSom), som.append(pedaco) else { throw gravador.error ?? Erro.parou("som") }
                    amostras += porSom
                }
                try espera(imagem)
                var novo: CVPixelBuffer?
                guard let reserva = quadros.pixelBufferPool, CVPixelBufferPoolCreatePixelBuffer(nil, reserva, &novo) == kCVReturnSuccess, let quadro = novo else {
                    throw Erro.parou("sem quadro")
                }
                pinta(quadro, n, ruido)
                guard quadros.append(quadro, withPresentationTime: CMTime(value: CMTimeValue(n), timescale: CMTimeScale(receita.quadros))) else {
                    throw gravador.error ?? Erro.parou("imagem")
                }
            }
        }
        imagem.markAsFinished()
        som.markAsFinished()
        let fim = DispatchSemaphore(value: 0)
        gravador.finishWriting { fim.signal() }
        fim.wait()
        if gravador.status != .completed { throw gravador.error ?? Erro.parou("não terminou") }
    }

    private static func pinta(_ quadro: CVPixelBuffer, _ n: Int, _ ruido: [UInt8]) {
        CVPixelBufferLockBaseAddress(quadro, [])
        defer { CVPixelBufferUnlockBaseAddress(quadro, []) }
        ruido.withUnsafeBytes { fonte in
            for plano in 0..<CVPixelBufferGetPlaneCount(quadro) {
                guard let base = CVPixelBufferGetBaseAddressOfPlane(quadro, plano) else { continue }
                let linha = CVPixelBufferGetBytesPerRowOfPlane(quadro, plano), altura = CVPixelBufferGetHeightOfPlane(quadro, plano)
                for y in 0..<altura {
                    let inicio = (y * 7919 + n * 104_729) % (fonte.count - linha) & ~1
                    memcpy(base + y * linha, fonte.baseAddress! + inicio, linha)
                }
            }
        }
    }

    private static func tom(_ inicio: Int, _ quantas: Int) -> CMSampleBuffer? {
        var descricao = AudioStreamBasicDescription(
            mSampleRate: 44100, mFormatID: kAudioFormatLinearPCM, mFormatFlags: kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked,
            mBytesPerPacket: 2, mFramesPerPacket: 1, mBytesPerFrame: 2, mChannelsPerFrame: 1, mBitsPerChannel: 16, mReserved: 0)
        var formato: CMAudioFormatDescription?
        CMAudioFormatDescriptionCreate(allocator: nil, asbd: &descricao, layoutSize: 0, layout: nil, magicCookieSize: 0, magicCookie: nil,
                                       extensions: nil, formatDescriptionOut: &formato)
        let onda = (0..<quantas).map { Int16(sin(Double(inicio + $0) * 2 * .pi * 440 / 44100) * 9000) }
        var novo: CMBlockBuffer?
        CMBlockBufferCreateWithMemoryBlock(allocator: nil, memoryBlock: nil, blockLength: quantas * 2, blockAllocator: nil, customBlockSource: nil,
                                           offsetToData: 0, dataLength: quantas * 2, flags: kCMBlockBufferAssureMemoryNowFlag, blockBufferOut: &novo)
        guard let bloco = novo, let descrito = formato else { return nil }
        CMBlockBufferReplaceDataBytes(with: onda, blockBuffer: bloco, offsetIntoDestination: 0, dataLength: quantas * 2)
        var amostra: CMSampleBuffer?
        CMAudioSampleBufferCreateReadyWithPacketDescriptions(allocator: nil, dataBuffer: bloco, formatDescription: descrito, sampleCount: quantas,
                                                             presentationTimeStamp: CMTime(value: CMTimeValue(inicio), timescale: 44100),
                                                             packetDescriptions: nil, sampleBufferOut: &amostra)
        return amostra
    }

    /// Completa até `minimoMB` com um bloco "free", que os tocadores pulam.
    private static func engorda(_ arquivo: URL) throws {
        let leitor = try FileHandle(forUpdating: arquivo)
        defer { try? leitor.close() }
        let tamanho = Int(try leitor.seekToEnd())
        var falta = minimoMB * 1_048_576 - tamanho
        guard falta > 8 else { return }
        var cabeca = Data()
        withUnsafeBytes(of: UInt32(falta).bigEndian) { cabeca.append(contentsOf: $0) }
        cabeca.append(contentsOf: Array("free".utf8))
        try leitor.write(contentsOf: cabeca)
        falta -= 8
        let bloco = Data(repeating: 7, count: 1 << 20)
        while falta > 0 {
            try leitor.write(contentsOf: bloco.prefix(falta))
            falta -= bloco.count
        }
    }

    /// O mesmo vídeo várias vezes seguidas, sem recomprimir: um vídeo longo e pesado em um instante.
    private static func repete(_ arquivo: URL, em destino: URL) -> String? {
        try? FileManager.default.removeItem(at: destino)
        let filme = AVURLAsset(url: arquivo), junto = AVMutableComposition()
        for tipo in [AVMediaType.video, .audio] {
            guard let faixa = filme.tracks(withMediaType: tipo).first,
                  let nova = junto.addMutableTrack(withMediaType: tipo, preferredTrackID: kCMPersistentTrackID_Invalid) else { return "sem faixa" }
            for volta in 0..<voltas {
                let inicio = CMTimeMultiply(filme.duration, multiplier: Int32(volta))
                do { try nova.insertTimeRange(faixa.timeRange, of: faixa, at: inicio) } catch { return "\(error)" }
            }
        }
        guard let saida = AVAssetExportSession(asset: junto, presetName: AVAssetExportPresetPassthrough) else { return "sem saída" }
        saida.outputURL = destino
        saida.outputFileType = .mp4
        let fim = DispatchSemaphore(value: 0)
        saida.exportAsynchronously { fim.signal() }
        fim.wait()
        return saida.status == .completed ? nil : "\(saida.error.map { "\($0)" } ?? "?")"
    }
}
