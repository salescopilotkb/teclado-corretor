<?php
/**
 * KEYCON — link curto dos produtos: keyconapp.com/l/<código> → página do produto.
 *
 * O .htaccess da raiz manda /l/<código> para cá. Pergunta ao Supabase para onde o
 * código leva (função resolve_short_link, supabase/short-links.sql, com a chave
 * anon, que é pública) e manda o cliente direto para lá. O WhatsApp e as outras
 * redes seguem o redirecionamento, então a prévia (foto e título) é a da página
 * do produto.
 *
 * Redirecionamento 302 (temporário): se a pessoa trocar o link do produto, quem
 * abrir o mesmo código vai para o link novo.
 */

const SUPABASE_URL = 'https://ldobmaflbrqruqfalkvi.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imxkb2JtYWZsYnJxcnVxZmFsa3ZpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI1MzEwOTEsImV4cCI6MjEwODEwNzA5MX0.k1WcYVSUeLarzNLIMC5lx0f-_8Citgajgu13KV2w1iw';

header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: no-referrer');

function not_found(): void {
  http_response_code(404);
  header('Cache-Control: no-store');
  $page = __DIR__ . '/404.html';
  if (is_file($page)) readfile($page);
  else echo 'Link not found';
  exit;
}

$code = isset($_GET['c']) ? (string) $_GET['c'] : '';
if (!preg_match('/^[A-Za-z0-9]{6,12}$/', $code)) not_found();

$body = json_encode(['p_code' => $code]);
$headers = [
  'apikey: ' . SUPABASE_ANON_KEY,
  'Authorization: Bearer ' . SUPABASE_ANON_KEY,
  'Content-Type: application/json',
  'Accept: application/json',
];
$endpoint = SUPABASE_URL . '/rest/v1/rpc/resolve_short_link';

$response = false;
if (function_exists('curl_init')) {
  $ch = curl_init($endpoint);
  curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => $body,
    CURLOPT_HTTPHEADER => $headers,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CONNECTTIMEOUT => 4,
    CURLOPT_TIMEOUT => 6,
  ]);
  $response = curl_exec($ch);
  if (curl_getinfo($ch, CURLINFO_HTTP_CODE) !== 200) $response = false;
  curl_close($ch);
} else {
  $ctx = stream_context_create(['http' => [
    'method' => 'POST',
    'header' => implode("\r\n", $headers),
    'content' => $body,
    'timeout' => 6,
  ]]);
  $response = @file_get_contents($endpoint, false, $ctx);
}

if ($response === false) {
  // Supabase fora do ar: não dá para saber o destino agora
  http_response_code(503);
  header('Retry-After: 30');
  header('Cache-Control: no-store');
  echo 'Please try again in a moment.';
  exit;
}

$url = json_decode($response, true);
// Só endereços http/https (o banco já confere; aqui confere de novo)
if (!is_string($url) || !preg_match('#^https?://[^\s/]+#i', $url) || preg_match('/[\r\n]/', $url)) not_found();

header('Cache-Control: private, max-age=300');
header('Location: ' . $url, true, 302);
exit;
