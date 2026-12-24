import Foundation
import UIKit
// React Native: cabeçalhos pelo CorretorKeyboardExtension-Bridging-Header.h

/**
 * KeyboardBridge (iOS) — mesma API JS do módulo Android:
 *   insertText, deleteBackward, sendEnter, switchKeyboard, getTargetApp,
 *   isKeyboardContext + eventos onKeyboardShow / onKeyboardHide.
 *
 * Diferenças do iPhone (regras da Apple para teclados):
 *   • Fotos, vídeos e áudios não entram direto na conversa: commitImage,
 *     shareMedia e shareWithCaption COPIAM o arquivo e respondem "copied"
 *     ("copied-large" se é grande e demora a aparecer); o JS pede para
 *     a pessoa tocar e segurar no campo e escolher Colar. O texto da ficha do
 *     produto (shareWithCaption) entra no campo na hora do toque.
 *   • shareAudio encaminha o áudio pelo compartilhamento do iPhone, aberto por cima do
 *     teclado (AudioShare): o WhatsApp não cola áudio.
 *   • Não há galeria, câmera nem microfone (pickMedia e requestMicPermission
 *     não existem aqui). openUrl e openApp abrem o WhatsApp e o app KEYCON
 *     enquanto KeyboardViewController.opensApps for true (ver o aviso lá).
 *   • hasFullAccess: sem o Acesso Total não há internet, dados do app
 *     (App Group), área de transferência nem vibração.
 */
@objc(KeyboardBridge)
final class KeyboardBridge: RCTEventEmitter {

    private static weak var current: KeyboardBridge?
    private var hasListeners = false

    override init() {
        super.init()
        KeyboardBridge.current = self
    }

    override static func requiresMainQueueSetup() -> Bool { true }
    override func supportedEvents() -> [String]! { ["onKeyboardShow", "onKeyboardHide", "onSelectionChange", "onBackPressed", "onClipboard", "onMediaProgress", "onNativeKey"] }
    override func startObserving() { hasListeners = true }
    override func stopObserving() { hasListeners = false }

    static func emit(_ name: String, body: [String: Any]) {
        guard let module = current, module.hasListeners else { return }
        module.sendEvent(withName: name, body: body)
    }

    private func onMain(_ resolve: @escaping RCTPromiseResolveBlock,
                        _ reject: @escaping RCTPromiseRejectBlock,
                        _ block: @escaping (KeyboardViewController) -> Any?) {
        let run = {
            guard let vc = KeyboardViewController.shared else {
                reject("E_IME_INACTIVE", "O teclado KEYCON não está ativo.", nil)
                return
            }
            resolve(block(vc))
        }
        // O módulo já roda na fila principal (methodQueue em KeyboardBridge.m): a letra entra
        // no campo na hora, sem esperar outra volta da fila
        if Thread.isMainThread { run() } else { DispatchQueue.main.async(execute: run) }
    }

    /// Como onMain, para o que lê ou escreve no campo de texto: só com o teclado na tela
    /// (ver KeyboardViewController.hasField). Escondido, o JS recebe o mesmo erro do Android.
    private func onField(_ resolve: @escaping RCTPromiseResolveBlock,
                         _ reject: @escaping RCTPromiseRejectBlock,
                         _ block: @escaping (KeyboardViewController) -> Any?) {
        let run = {
            guard let vc = KeyboardViewController.shared, vc.hasField else {
                reject("E_IME_INACTIVE", "O teclado KEYCON não está ativo.", nil)
                return
            }
            resolve(block(vc))
        }
        if Thread.isMainThread { run() } else { DispatchQueue.main.async(execute: run) }
    }

    @objc func insertText(_ text: String,
                          resolver resolve: @escaping RCTPromiseResolveBlock,
                          rejecter reject: @escaping RCTPromiseRejectBlock) {
        onField(resolve, reject) { $0.insert(text); return true }
    }

    @objc func deleteBackward(_ resolve: @escaping RCTPromiseResolveBlock,
                              rejecter reject: @escaping RCTPromiseRejectBlock) {
        onField(resolve, reject) { $0.deleteBackward(); return true }
    }

    @objc func sendEnter(_ resolve: @escaping RCTPromiseResolveBlock,
                         rejecter reject: @escaping RCTPromiseRejectBlock) {
        onField(resolve, reject) { $0.sendEnter(); return true }
    }

    @objc func getInputContext(_ resolve: @escaping RCTPromiseResolveBlock,
                               rejecter reject: @escaping RCTPromiseRejectBlock) {
        onField(resolve, reject) { $0.inputContext() }
    }

    @objc func replaceTextBeforeCursor(_ count: NSNumber,
                                       text: String,
                                       resolver resolve: @escaping RCTPromiseResolveBlock,
                                       rejecter reject: @escaping RCTPromiseRejectBlock) {
        onField(resolve, reject) { $0.replaceTextBeforeCursor(count.intValue, text); return true }
    }

    @objc func moveCursor(_ offset: NSNumber,
                          resolver resolve: @escaping RCTPromiseResolveBlock,
                          rejecter reject: @escaping RCTPromiseRejectBlock) {
        onField(resolve, reject) { $0.moveCursor(offset.intValue); return true }
    }

    @objc func moveCursorLines(_ lines: NSNumber,
                               resolver resolve: @escaping RCTPromiseResolveBlock,
                               rejecter reject: @escaping RCTPromiseRejectBlock) {
        onField(resolve, reject) { $0.moveCursorLines(lines.intValue); return true }
    }

    @objc func setExpanded(_ expanded: Bool,
                           resolver resolve: @escaping RCTPromiseResolveBlock,
                           rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.setExpanded(expanded); return true }
    }

    @objc func setHeightMode(_ mode: String,
                             resolver resolve: @escaping RCTPromiseResolveBlock,
                             rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.setHeightMode(KeyboardViewController.HeightMode(rawValue: mode) ?? .normal); return true }
    }

    @objc func setKeyboardHeight(_ dp: NSNumber,
                                 resolver resolve: @escaping RCTPromiseResolveBlock,
                                 rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.setCustomHeight(CGFloat(truncating: dp)); return true }
    }

    @objc func getKeyboardHeights(_ resolve: @escaping RCTPromiseResolveBlock,
                                  rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.heights() }
    }

    @objc func hapticLongPress(_ resolve: @escaping RCTPromiseResolveBlock,
                               rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.hapticLongPress(); return true }
    }

    @objc func hapticCursorMode(_ resolve: @escaping RCTPromiseResolveBlock,
                                rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.hapticCursorMode(); return true }
    }

    @objc func hapticTick(_ resolve: @escaping RCTPromiseResolveBlock,
                          rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.hapticTick(); return true }
    }

    /// Modo pouca energia ligado e iPhone com pouca memória (menos de 3 GB): o
    /// teclado entra no modo leve (sem enfeites).
    @objc func getDeviceHints(_ resolve: @escaping RCTPromiseResolveBlock,
                              rejecter reject: @escaping RCTPromiseRejectBlock) {
        let info = ProcessInfo.processInfo
        resolve([
            "powerSave": info.isLowPowerModeEnabled,
            "lowEnd": info.physicalMemory < 3 * 1024 * 1024 * 1024,
        ])
    }

    @objc func setKeySizeExtra(_ dp: NSNumber,
                               resolver resolve: @escaping RCTPromiseResolveBlock,
                               rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.setKeySizeExtra(CGFloat(truncating: dp)); return true }
    }

    @objc func keyFeedback(_ level: NSNumber,
                           sound: NSString,
                           resolver resolve: @escaping RCTPromiseResolveBlock,
                           rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.keyFeedback(level.intValue, sound as String); return true }
    }

    /**
     * Nomes da agenda e substituições de texto da pessoa (UILexicon), para o corretor:
     * [{ input: "obg", text: "obrigado" }, { input: "João", text: "João" }, ...].
     * O iPhone entrega isto a qualquer teclado (não precisa do Acesso Total nem de
     * permissão dos contatos). Fica só na memória do JS (src/keyboard/typing/systemLexicon.ts).
     */
    @objc func getSystemLexicon(_ resolve: @escaping RCTPromiseResolveBlock,
                                rejecter reject: @escaping RCTPromiseRejectBlock) {
        DispatchQueue.main.async {
            guard let vc = KeyboardViewController.shared else {
                reject("E_IME_INACTIVE", "O teclado KEYCON não está ativo.", nil)
                return
            }
            vc.requestSupplementaryLexicon { lexicon in
                let entries = lexicon.entries.prefix(5000).map { ["input": $0.userInput, "text": $0.documentText] }
                resolve(Array(entries))
            }
        }
    }

    // MARK: Teclado novo (teste) — src/keyboard/components/NativeKeys.tsx

    /// Estado do JS para as teclas nativas (o que fazer no espaço, shift, palavra atual).
    /// Sem resposta: vem depois das edições do próprio JS, na mesma fila.
    @objc func setNativeKeysState(_ state: NSDictionary) {
        KeyconKeysView.current?.applyHint(state)
    }

    /// Dicionário do idioma para a "tecla invisível" das teclas nativas (linhas "chave\trank").
    @objc func setNativeLexicon(_ lang: String, text: String) {
        KeyconKeyLexicon.load(lang: lang, text: text)
    }

    @objc func hasFullAccess(_ resolve: @escaping RCTPromiseResolveBlock,
                             rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.hasFullAccess }
    }

    /// Texto copiado, só quando a pessoa pede ("Colar e traduzir" no painel de tradução).
    /// Precisa do Acesso Total; o iPhone pode perguntar "Permitir colar?". Sem texto = null.
    @objc func readClipboardText(_ resolve: @escaping RCTPromiseResolveBlock,
                                 rejecter reject: @escaping RCTPromiseRejectBlock) {
        DispatchQueue.main.async {
            guard let vc = KeyboardViewController.shared, vc.hasFullAccess else {
                reject("E_FULL_ACCESS", "Ative o Acesso Total do teclado KEYCON para colar.", nil)
                return
            }
            guard UIPasteboard.general.hasStrings, let text = UIPasteboard.general.string, !text.isEmpty else {
                resolve(nil)
                return
            }
            resolve(text)
        }
    }

    // MARK: - Fotos, vídeos e áudios: copiar para colar

    /// Copia os arquivos e responde "copied" (ou rejeita com o motivo em português).
    private func copyMedia(_ urls: [String],
                           caption: String?,
                           original: Bool = false,
                           names: [String]? = nil,
                           _ resolve: @escaping RCTPromiseResolveBlock,
                           _ reject: @escaping RCTPromiseRejectBlock) {
        DispatchQueue.main.async {
            guard let vc = KeyboardViewController.shared else {
                reject("E_IME_INACTIVE", "O teclado KEYCON não está ativo.", nil)
                return
            }
            guard vc.hasFullAccess else {
                reject("E_FULL_ACCESS", MediaPasteboard.Failure.noFullAccess.errorDescription, nil)
                return
            }
            // Fechou antes de o texto da ficha entrar: não há campo para ele
            if caption?.isEmpty == false, !vc.hasField {
                reject("E_IME_INACTIVE", "O teclado KEYCON não está ativo.", nil)
                return
            }
            // Ficha do produto: o texto entra já, com o teclado certamente aberto nesta conversa. A foto
            // leva um instante: se a pessoa fechasse o teclado, o texto se perderia. Cancelar tira o texto
            let removeCaption = caption.flatMap { $0.isEmpty ? nil : vc.insertCaption($0) }
            // Andamento (baixar e preparar o vídeo): o JS mostra a porcentagem
            let progress: MediaPasteboard.Progress = { phase, fraction in
                DispatchQueue.main.async { KeyboardBridge.emit("onMediaProgress", body: ["phase": phase, "progress": fraction]) }
            }
            var opened = false
            let together = names.map { names in
                MediaPasteboard.Together(names: names) { files, done in
                    AudioShare.open(files) { error in
                        opened = error == nil
                        done(error)
                    }
                }
            }
            MediaPasteboard.copy(urls, original: original, together: together, progress: progress) { result in
                switch result {
                case .success where opened:
                    resolve("opened")
                case .success(let large):
                    // "copied-large": passou do tamanho que o teclado procura mandar, e demora mais para aparecer
                    resolve(large ? "copied-large" : "copied")
                case .failure(let failure):
                    let cancelled = (failure.reason as? MediaPasteboard.Failure) == .cancelled
                    if cancelled { removeCaption?() }
                    let reason = failure.reason as NSError
                    // Com vários arquivos, o JS diz qual deles falhou
                    let info: [String: Any] = failure.index.map { ["file": $0 + 1] } ?? [:]
                    reject(cancelled ? "E_CANCELLED" : "E_COPY", reason.localizedDescription,
                           NSError(domain: reason.domain, code: reason.code, userInfo: info))
                }
            }
        }
    }

    /// O iPhone fechou o teclado no meio de um envio? "again" (preparava um vídeo, e é só tocar nele de
    /// novo), "stopped" (baixava ou copiava) ou null.
    @objc func takeUnfinishedVideo(_ resolve: @escaping RCTPromiseResolveBlock,
                                   rejecter reject: @escaping RCTPromiseRejectBlock) {
        let stopped = MediaPasteboard.takeStopped()
        resolve(KeyconSmartVideo.takeUnfinished() ? "again" : stopped ? "stopped" : nil)
    }

    /// Botão Cancelar, enquanto baixa e prepara o arquivo.
    @objc func cancelMedia(_ resolve: @escaping RCTPromiseResolveBlock,
                           rejecter reject: @escaping RCTPromiseRejectBlock) {
        DispatchQueue.main.async {
            MediaPasteboard.cancel()
            AudioShare.cancel()
            resolve(true)
        }
    }

    @objc func commitImage(_ url: String,
                           description: String,
                           resolver resolve: @escaping RCTPromiseResolveBlock,
                           rejecter reject: @escaping RCTPromiseRejectBlock) {
        copyMedia([url], caption: nil, resolve, reject)
    }

    @objc func shareMedia(_ urls: [String],
                          resolver resolve: @escaping RCTPromiseResolveBlock,
                          rejecter reject: @escaping RCTPromiseRejectBlock) {
        copyMedia(urls, caption: nil, resolve, reject)
    }

    /// Vários arquivos do Locker. Só fotos: copia ("copied"), e o WhatsApp cola todas. Com vídeo, áudio ou
    /// documento: abre o compartilhamento com todos juntos ("opened"), porque ele só cola o primeiro vídeo.
    @objc func shareTogether(_ urls: [String],
                             names: [String],
                             resolver resolve: @escaping RCTPromiseResolveBlock,
                             rejecter reject: @escaping RCTPromiseRejectBlock) {
        copyMedia(urls, caption: nil, names: names, resolve, reject)
    }

    /// Áudios: baixa e abre o compartilhamento do iPhone por cima do teclado. Responde quando ele abriu.
    @objc func shareAudio(_ urls: [String],
                          names: [String],
                          resolver resolve: @escaping RCTPromiseResolveBlock,
                          rejecter reject: @escaping RCTPromiseRejectBlock) {
        guard let vc = KeyboardViewController.shared else {
            reject("E_IME_INACTIVE", "O teclado KEYCON não está ativo.", nil)
            return
        }
        guard vc.hasFullAccess else {
            reject("E_FULL_ACCESS", MediaPasteboard.Failure.noFullAccess.errorDescription, nil)
            return
        }
        AudioShare.share(urls, names: names, progress: { phase, fraction in
            KeyboardBridge.emit("onMediaProgress", body: ["phase": phase, "progress": fraction])
        }, completion: { error in
            guard let error = error else { resolve("opened"); return }
            let cancelled = (error as? MediaPasteboard.Failure) == .cancelled
            reject(cancelled ? "E_CANCELLED" : "E_COPY", error.localizedDescription, error)
        })
    }

    /// Fotos e vídeos como arquivo: os bytes originais, sem converter nem otimizar.
    @objc func shareAsFiles(_ urls: [String],
                            names: [String],
                            resolver resolve: @escaping RCTPromiseResolveBlock,
                            rejecter reject: @escaping RCTPromiseRejectBlock) {
        copyMedia(urls, caption: nil, original: true, resolve, reject)
    }

    @objc func shareWithCaption(_ urls: [String],
                                caption: String,
                                resolver resolve: @escaping RCTPromiseResolveBlock,
                                rejecter reject: @escaping RCTPromiseRejectBlock) {
        copyMedia(urls, caption: caption, resolve, reject)
    }

    /// O JS sabe se o teclado abre apps (KeyboardViewController.opensApps).
    override func constantsToExport() -> [AnyHashable: Any]! {
        ["opensApps": KeyboardViewController.opensApps]
    }

    /// Abre um link: a conversa do cliente no WhatsApp, o app KEYCON numa tela (keycon://...).
    @objc func openUrl(_ url: String,
                       resolver resolve: @escaping RCTPromiseResolveBlock,
                       rejecter reject: @escaping RCTPromiseRejectBlock) {
        guard let parsed = URL(string: url) else {
            reject("E_URL", "Link inválido.", nil)
            return
        }
        DispatchQueue.main.async {
            guard let vc = KeyboardViewController.shared, vc.openExternal(parsed) else {
                reject("E_OPEN", "Não foi possível abrir o link.", nil)
                return
            }
            resolve(true)
        }
    }

    @objc func openApp(_ resolve: @escaping RCTPromiseResolveBlock,
                       rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.openExternal(URL(string: "keycon://")!) }
    }

    @objc func setTopAdjust(_ dp: NSNumber,
                            resolver resolve: @escaping RCTPromiseResolveBlock,
                            rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.setTopAdjust(CGFloat(truncating: dp)); return true }
    }

    /// Há texto copiado? (sem ler o texto; null = nada copiado ou sem Acesso Total)
    @objc func getClipboard(_ resolve: @escaping RCTPromiseResolveBlock,
                            rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.clipboardInfo() ?? NSNull() }
    }

    /// Botão Colar do teclado: põe no campo o texto copiado (o iPhone pode perguntar "Permitir colar?").
    @objc func pasteClipboard(_ resolve: @escaping RCTPromiseResolveBlock,
                              rejecter reject: @escaping RCTPromiseRejectBlock) {
        onField(resolve, reject) { $0.pasteText() }
    }

    @objc func switchKeyboard(_ resolve: @escaping RCTPromiseResolveBlock,
                              rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.switchKeyboard(); return true }
    }

    @objc func getTargetApp(_ resolve: @escaping RCTPromiseResolveBlock,
                            rejecter reject: @escaping RCTPromiseRejectBlock) {
        resolve(nil)
    }

    @objc func isKeyboardContext(_ resolve: @escaping RCTPromiseResolveBlock,
                                 rejecter reject: @escaping RCTPromiseRejectBlock) {
        resolve(KeyboardViewController.shared != nil)
    }

    @objc func isKeyboardEnabled(_ resolve: @escaping RCTPromiseResolveBlock,
                                 rejecter reject: @escaping RCTPromiseRejectBlock) {
        resolve(false)
    }

    @objc func isKeyboardSelected(_ resolve: @escaping RCTPromiseResolveBlock,
                                  rejecter reject: @escaping RCTPromiseRejectBlock) {
        resolve(KeyboardViewController.shared != nil)
    }

    @objc func openInputMethodPicker(_ resolve: @escaping RCTPromiseResolveBlock,
                                     rejecter reject: @escaping RCTPromiseRejectBlock) {
        resolve(false)
    }

    @objc func openKeyboardSettings(_ resolve: @escaping RCTPromiseResolveBlock,
                                    rejecter reject: @escaping RCTPromiseRejectBlock) {
        resolve(false)
    }
}
