import UIKit

/**
 * Cria as teclas do teclado novo (KeyconKeysView) para o React Native
 * (src/keyboard/components/NativeKeys.tsx → requireNativeComponent('KeyconKeysView')).
 */
@objc(KeyconKeysViewManager)
final class KeyconKeysViewManager: RCTViewManager {
    override func view() -> UIView! {
        KeyconKeysView(frame: .zero)
    }
}
