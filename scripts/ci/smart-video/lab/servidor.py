"""Servidor do laboratório, com os problemas de uma internet de verdade.

/arquivo        normal, e continua do meio quando pedem (Range), como a nuvem do KEYCON
/lento/arquivo  leva uns 24 s (a foto do produto, 2 min: o robô às vezes para 40 s)
/arrasta/arquivo  leva uns 70 s
/cai/arquivo    a conexão cai na metade, só na primeira vez
/caindo/arquivo  a conexão cai toda vez, com um décimo do arquivo por vez
/semfim/arquivo  não diz o tamanho e repete o arquivo sem parar
/mudo/arquivo   aceita o pedido e nunca responde

Uso: python3 servidor.py <pasta> <porta>
"""
import http.server
import os
import re
import socket
import sys
import time

DEMORA = {'lento': 24, 'arrasta': 70}
caidos = set()


class Pedido(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def do_GET(self):
        modo, _, nome = self.path.lstrip('/').rpartition('/')
        if modo == 'mudo':
            time.sleep(300)
            self.close_connection = True
            return
        caminho = os.path.join(self.directory, nome)
        if not os.path.isfile(caminho):
            self.send_error(404)
            return
        total = os.path.getsize(caminho)
        if modo == 'semfim':
            self.send_response(200)
            self.send_header('Content-Type', self.guess_type(caminho))
            self.send_header('Connection', 'close')
            self.end_headers()
            self.close_connection = True
            with open(caminho, 'rb') as arquivo:
                dados, enviado = arquivo.read(), 0
            try:
                while enviado < 1 << 30:
                    self.wfile.write(dados)
                    enviado += len(dados)
            except OSError:
                self.log_message('"%s" parou depois de %d', self.path, enviado)
            return
        pedido = re.match(r'bytes=(\d+)-(\d*)', self.headers.get('Range', ''))
        posicao = int(pedido.group(1)) if pedido else 0
        # As miniaturas pedem pedaços: mandar o arquivo inteiro (1 GB) travava o simulador
        fim = min(int(pedido.group(2)) + 1, total) if pedido and pedido.group(2) else total
        pediu = fim
        self.send_response(206 if pedido else 200)
        self.send_header('Content-Type', self.guess_type(caminho))
        self.send_header('Content-Length', str(fim - posicao))
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('ETag', '"%s-%d"' % (nome, total))
        self.send_header('Last-Modified', self.date_time_string(int(os.path.getmtime(caminho))))
        if pedido:
            self.send_header('Content-Range', 'bytes %d-%d/%d' % (posicao, fim - 1, total))
        self.end_headers()
        if modo == 'cai' and self.path not in caidos:
            caidos.add(self.path)
            fim = total // 2
        if modo == 'caindo':
            fim = min(posicao + total // 10, total)
        partes = 100
        with open(caminho, 'rb') as arquivo:
            arquivo.seek(posicao)
            while posicao < fim:
                dados = arquivo.read(min(fim - posicao, total // partes + 1 if modo in DEMORA else 1 << 20))
                try:
                    self.wfile.write(dados)
                except OSError:
                    self.log_message('"%s" parou em %d de %d', self.path, posicao, total)
                    self.close_connection = True
                    return
                posicao += len(dados)
                if modo in DEMORA:
                    time.sleep((120 if nome == 'foto.jpg' else DEMORA[modo]) / partes)
        if fim < pediu:
            self.log_message('"%s" derrubado em %d de %d', self.path, posicao, total)
            self.close_connection = True
            self.connection.shutdown(socket.SHUT_RDWR)

    def log_message(self, formato, *valores):
        faixa = self.headers.get('Range') if getattr(self, 'headers', None) else None
        sys.stderr.write('%s %s%s\n' % (time.strftime('%H:%M:%S'), formato % valores, ' ' + faixa if faixa else ''))
        sys.stderr.flush()


if __name__ == '__main__':
    pasta, porta = sys.argv[1], int(sys.argv[2])
    servidor = http.server.ThreadingHTTPServer(('127.0.0.1', porta), lambda *a: Pedido(*a, directory=pasta))
    servidor.daemon_threads = True
    servidor.serve_forever()
