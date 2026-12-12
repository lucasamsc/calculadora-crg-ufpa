# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Lucas Samuel Santiago Camelo (@lucasamsc)

import argparse
import json
import os
import socket
import threading
import webbrowser
from email.parser import BytesParser
from email.policy import default as default_email_policy
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from parser_historico import parse_historico_pdf

BASE_DIR = Path(__file__).resolve().parent
MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB


def _extract_pdf_bytes(content_type: str, raw_body: bytes) -> bytes:
    """Extrai os bytes do PDF tanto de envio binário direto quanto de multipart/form-data."""
    if "multipart/form-data" in content_type.lower():
        header_bytes = f"Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n".encode("utf-8")
        msg = BytesParser(policy=default_email_policy).parsebytes(header_bytes + raw_body)
        for part in msg.iter_parts():
            filename = part.get_filename()
            part_ctype = part.get_content_type()
            if filename or part_ctype == "application/pdf":
                payload = part.get_payload(decode=True)
                if payload:
                    return payload
        raise ValueError("Nenhum arquivo PDF encontrado na requisição multipart.")

    return raw_body


class CalculadoraOfflineHandler(SimpleHTTPRequestHandler):
    """Servidor HTTP local e 100% offline para a Calculadora de CRG UFPA."""

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store, must-revalidate")
        super().end_headers()

    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if self.path.split("?", 1)[0] == "/api/health":
            self._send_json(HTTPStatus.OK, {"status": "ok", "offline": True})
            return
        super().do_GET()

    def do_POST(self) -> None:
        route = self.path.split("?", 1)[0]
        if route != "/api/parse-pdf":
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Rota não encontrada."})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            content_length = 0

        if content_length <= 0:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Arquivo PDF vazio ou não enviado."})
            return

        if content_length > MAX_UPLOAD_BYTES:
            self._send_json(
                HTTPStatus.REQUEST_ENTITY_TOO_LARGE,
                {"error": "O arquivo excede o limite permitido de 25 MB."},
            )
            return

        try:
            raw_body = self.rfile.read(content_length)
            content_type = self.headers.get("Content-Type", "application/pdf")
            pdf_bytes = _extract_pdf_bytes(content_type, raw_body)

            if not pdf_bytes.startswith(b"%PDF"):
                raise ValueError("O arquivo enviado não é um documento PDF válido.")

            result = parse_historico_pdf(pdf_bytes)
            self._send_json(HTTPStatus.OK, result)
        except ValueError as exc:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
        except Exception as exc:
            self._send_json(
                HTTPStatus.INTERNAL_SERVER_ERROR,
                {"error": f"Falha ao ler o PDF do histórico: {exc}"},
            )


def find_available_port(host: str, preferred_port: int) -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        if sock.connect_ex((host, preferred_port)) != 0:
            return preferred_port
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind((host, 0))
        return sock.getsockname()[1]


def main() -> None:
    parser = argparse.ArgumentParser(description="Servidor local offline da Calculadora de CRG - UFPA")
    parser.add_argument("--host", default="127.0.0.1", help="Host local (padrão: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8000, help="Porta local (padrão: 8000)")
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Não abre o navegador automaticamente ao iniciar",
    )
    args = parser.parse_args()

    os.chdir(BASE_DIR)
    port = find_available_port(args.host, args.port)
    handler = partial(CalculadoraOfflineHandler, directory=str(BASE_DIR))
    server = ThreadingHTTPServer((args.host, port), handler)

    url = f"http://{args.host}:{port}"
    print("=" * 60)
    print("  Calculadora de CRG e Integralização UFPA (Modo Offline)")
    print(f"  Acesse no navegador: {url}")
    print("  Pressione Ctrl+C para encerrar.")
    print("=" * 60)

    if not args.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nEncerrando servidor local...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
