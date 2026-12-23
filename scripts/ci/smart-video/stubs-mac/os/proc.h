// Só para o teste no Mac: lá esta função do iPhone não existe (0 = sem a medida).
#include <stddef.h>
static inline size_t os_proc_available_memory(void) { return 0; }
