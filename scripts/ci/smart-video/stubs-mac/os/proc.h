// Só para o teste no Mac: lá esta função do iPhone não existe. O teste diz quanta memória "sobra".
#include <stddef.h>
extern size_t testeMemoriaLivre(void);
static inline size_t os_proc_available_memory(void) { return testeMemoriaLivre(); }
