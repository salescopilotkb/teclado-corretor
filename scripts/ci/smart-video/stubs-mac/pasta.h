// Só para o teste no Mac (clang -include): cada parte com a sua pasta temporária. O iPhone dá uma
// a cada app; a do Mac é uma só para todos os processos, mesmo com outro TMPDIR.
#import <Foundation/Foundation.h>
static inline NSString *testeTemp(void) { return @(getenv("TMPDIR")); }
#define NSTemporaryDirectory testeTemp
