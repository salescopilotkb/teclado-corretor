<?php
/**
 * Prévia do link da pasta (o cartão que o WhatsApp, o iMessage, o Instagram e outros
 * mostram na conversa): a capa que a pessoa escolheu no app, o nome da pasta e o da empresa.
 *
 * Esses apps leem a página sem rodar o JavaScript dela, e a página do Locker é igual para
 * todas as pastas. O .htaccess manda para cá SÓ os robôs de prévia; quem toca no link abre
 * a página de sempre.
 *
 *   previa.php?d=<código>     → o HTML com o título e a imagem da pasta
 *   previa.php?capa=<código>  → a capa em JPEG 1200 × 630, leve (o WhatsApp ignora imagem pesada)
 *
 * Lê a mesma função pública da página (locker-public): pasta privada, na lixeira ou de
 * plano sem link responde "não existe", e a prévia sai a genérica do KEYCON.
 */

const FONTE = 'https://ldobmaflbrqruqfalkvi.supabase.co/functions/v1/';
const SITE = 'https://locker.keyconapp.com';
const PADRAO = 'https://keyconapp.com/img/og-keycon.png';
const LARGURA = 1200;
const ALTURA = 630;
const MAX_IMAGEM = 15728640; // 15 MB
const MAX_PONTOS = 24000000; // o que a memória da hospedagem aguenta abrir

/** Baixa um endereço da função pública (nenhum outro). null = não deu. */
function baixar(string $url, int $max): ?string {
    if (strpos($url, FONTE) !== 0) return null;
    $c = curl_init($url);
    $corpo = '';
    curl_setopt_array($c, [
        CURLOPT_FOLLOWLOCATION => true, // a imagem responde com o endereço dela no Cloudflare
        CURLOPT_MAXREDIRS => 3,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_CONNECTTIMEOUT => 4,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_WRITEFUNCTION => function ($c, $parte) use (&$corpo, $max) {
            $corpo .= $parte;
            return strlen($corpo) > $max ? 0 : strlen($parte);
        },
    ]);
    $ok = curl_exec($c);
    $status = curl_getinfo($c, CURLINFO_HTTP_CODE);
    curl_close($c);
    return $ok && $status === 200 && $corpo !== '' ? $corpo : null;
}

function pasta(string $codigo): ?array {
    if (!preg_match('/^[a-f0-9]{32}$/', $codigo)) return null;
    $dados = json_decode(baixar(FONTE . 'locker-public?d=' . $codigo, 5242880) ?? '', true);
    return isset($dados['folder']['root']['name']) ? $dados : null;
}

/** A capa cortada no formato da prévia, em JPEG. null = não é uma imagem que dê para abrir. */
function capaLeve(string $bytes): ?string {
    if (!function_exists('imagecreatefromstring')) return null;
    $medida = @getimagesizefromstring($bytes);
    if (!$medida || $medida[0] * $medida[1] > MAX_PONTOS) return null;
    $de = @imagecreatefromstring($bytes);
    if (!$de) return null;
    [$w, $h] = [imagesx($de), imagesy($de)];
    // Preenche o quadro inteiro, cortando o que sobra igual dos dois lados
    $escala = max(LARGURA / $w, ALTURA / $h);
    $cw = (int) round(LARGURA / $escala);
    $ch = (int) round(ALTURA / $escala);
    $para = imagecreatetruecolor(LARGURA, ALTURA);
    imagefill($para, 0, 0, imagecolorallocate($para, 17, 17, 17));
    imagecopyresampled($para, $de, 0, 0, intdiv($w - $cw, 2), intdiv($h - $ch, 2), LARGURA, ALTURA, $cw, $ch);
    imageinterlace($para, true);
    // O WhatsApp só mostra a imagem grande quando ela é leve: até uns 300 KB
    foreach ([84, 74, 62, 48] as $qualidade) {
        ob_start();
        imagejpeg($para, null, $qualidade);
        $jpeg = ob_get_clean();
        if (strlen($jpeg) <= 290000) break;
    }
    return $jpeg;
}

if (isset($_GET['capa'])) {
    $capa = pasta((string) $_GET['capa'])['folder']['cover'] ?? null;
    $jpeg = null;
    if ($capa) {
        // Pronta de um pedido anterior (outra capa tem outro endereço, então outra cópia)
        $guardada = sys_get_temp_dir() . '/keycon-capa-' . md5($capa) . '.jpg';
        $jpeg = is_file($guardada) ? file_get_contents($guardada) : null;
        if (!$jpeg) {
            $bytes = baixar($capa, MAX_IMAGEM);
            $jpeg = $bytes ? capaLeve($bytes) : null;
            if ($jpeg) @file_put_contents($guardada, $jpeg, LOCK_EX);
        }
    }
    if (!$jpeg) {
        header('Location: ' . PADRAO, true, 302);
        exit;
    }
    header('Content-Type: image/jpeg');
    header('Content-Length: ' . strlen($jpeg));
    header('Cache-Control: public, max-age=86400');
    echo $jpeg;
    exit;
}

$codigo = (string) ($_GET['d'] ?? '');
$dados = pasta($codigo);
$capa = $dados['folder']['cover'] ?? null;
$titulo = $dados ? $dados['folder']['root']['name'] : 'Locker · KEYCON';
$dono = trim($dados['owner']['name'] ?? '');
$texto = $dono !== '' ? $dono : 'KEYCON';
$url = SITE . ($dados ? '/d/' . $codigo : '/');
// A capa nova ganha outro endereço: o WhatsApp não mostra a antiga que ele guardou
$imagem = $capa ? SITE . '/capa/' . $codigo . '.jpg?v=' . substr(md5($capa), 0, 8) : PADRAO;

$t = function (string $s): string {
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
};
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache');
?>
<!doctype html>
<html prefix="og: https://ogp.me/ns#">
  <head>
    <meta charset="UTF-8" />
    <meta name="robots" content="noindex" />
    <title><?= $t($titulo) ?></title>
    <meta name="description" content="<?= $t($texto) ?>" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="KEYCON" />
    <meta property="og:url" content="<?= $t($url) ?>" />
    <meta property="og:title" content="<?= $t($titulo) ?>" />
    <meta property="og:description" content="<?= $t($texto) ?>" />
    <meta property="og:image" content="<?= $t($imagem) ?>" />
    <meta property="og:image:secure_url" content="<?= $t($imagem) ?>" />
    <meta property="og:image:type" content="<?= $capa ? 'image/jpeg' : 'image/png' ?>" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="<?= $t($titulo) ?>" />
    <meta name="twitter:card" content="summary_large_image" />
  </head>
  <body><a href="<?= $t($url) ?>"><?= $t($titulo) ?></a></body>
</html>
