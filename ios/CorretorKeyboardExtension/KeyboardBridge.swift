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
 *     shareMedia e shareWithCaption COPIAM o arquivo e respondem "copied";
 *     o JS pede para a pessoa tocar e segurar no campo e escolher Colar.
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
    override func supportedEvents() -> [String]! { ["onKeyboardShow", "onKeyboardHide", "onSelectionChange", "onBackPressed", "onClipboard", "onMediaProgress"] }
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

    @objc func insertText(_ text: String,
                          resolver resolve: @escaping RCTPromiseResolveBlock,
                          rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.insert(text); return true }
    }

    @objc func deleteBackward(_ resolve: @escaping RCTPromiseResolveBlock,
                              rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.deleteBackward(); return true }
    }

    @objc func sendEnter(_ resolve: @escaping RCTPromiseResolveBlock,
                         rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.sendEnter(); return true }
    }

    @objc func getInputContext(_ resolve: @escaping RCTPromiseResolveBlock,
                               rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.inputContext() }
    }

    @objc func replaceTextBeforeCursor(_ count: NSNumber,
                                       text: String,
                                       resolver resolve: @escaping RCTPromiseResolveBlock,
                                       rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.replaceTextBeforeCursor(count.intValue, text); return true }
    }

    @objc func moveCursor(_ offset: NSNumber,
                          resolver resolve: @escaping RCTPromiseResolveBlock,
                          rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.moveCursor(offset.intValue); return true }
    }

    @objc func moveCursorLines(_ lines: NSNumber,
                               resolver resolve: @escaping RCTPromiseResolveBlock,
                               rejecter reject: @escaping RCTPromiseRejectBlock) {
        onMain(resolve, reject) { $0.moveCursorLines(lines.intValue); return true }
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
            // Andamento (baixar e preparar o vídeo): o JS mostra a porcentagem
            let progress: MediaPasteboard.Progress = { phase, fraction in
                DispatchQueue.main.async { KeyboardBridge.emit("onMediaProgress", body: ["phase": phase, "progress": fraction]) }
            }
            MediaPasteboard.copy(urls, original: original, progress: progress) { result in
                switch result {
                case .success:
                    // Ficha do produto: o texto entra no campo; a foto vai copiada para colar junto
                    if let caption = caption, !caption.isEmpty { vc.insert(caption) }
                    resolve("copied")
                case .failure(MediaPasteboard.Failure.cancelled):
                    reject("E_CANCELLED", MediaPasteboard.Failure.cancelled.errorDescription, nil)
                case .failure(let error):
                    reject("E_COPY", error.localizedDescription, error)
                }
            }
        }
    }

    /// Botão Cancelar, enquanto baixa e prepara o arquivo.
    @objc func cancelMedia(_ resolve: @escaping RCTPromiseResolveBlock,
                           rejecter reject: @escaping RCTPromiseRejectBlock) {
        DispatchQueue.main.async {
            MediaPasteboard.cancel()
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
        onMain(resolve, reject) { $0.pasteText() }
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
