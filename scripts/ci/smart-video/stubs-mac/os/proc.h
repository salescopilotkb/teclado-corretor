// Só para o teste no Mac: lá esta função do iPhone não existe. O teste diz quanta memória "sobra"
// (0 = sem a medida, como no simulador).
#include <stddef.h>
extern size_t testeMemoriaLivre(void);
static inline size_t os_proc_available_memory(void) { return testeMemoriaLivre(); }
