# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Lucas Samuel Santiago Camelo (@lucasamsc)

import json
import re
import threading
import unittest
import urllib.error
import urllib.request
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

from app import BASE_DIR, CalculadoraOfflineHandler
from parser_historico import (
    clean_subject_name,
    extract_equivalencias_ch,
    map_media_and_situacao,
    map_symbol_to_tipo,
    normalize_periodo_letivo,
)


class TestParserRules(unittest.TestCase):
    def test_symbol_mapping_all_seven_cases(self) -> None:
        self.assertEqual(map_symbol_to_tipo("", "CALCULO I"), "obrigatoria")
        self.assertEqual(map_symbol_to_tipo("e", "INTELIGENCIA ARTIFICIAL"), "obrigatoria")
        self.assertEqual(map_symbol_to_tipo("*", "REDES MOVEIS"), "optativa")
        self.assertEqual(map_symbol_to_tipo("&", "COMUNICACOES OPTICAS"), "optativa")
        self.assertEqual(map_symbol_to_tipo("#", "LIBRAS"), "eletiva")
        self.assertEqual(map_symbol_to_tipo("@", "TRABALHO DE CONCLUSAO DE CURSO"), "obrigatoria")
        self.assertEqual(
            map_symbol_to_tipo("@", "ATIVIDADES CURRICULARES DE EXTENSAO I"),
            "extensao",
        )
        self.assertEqual(
            map_symbol_to_tipo("@", "ATIVIDADES COMPLEMENTARES"),
            "complementar",
        )
        self.assertEqual(map_symbol_to_tipo("§", "TOPICOS ESPECIAIS"), "optativa")
        self.assertEqual(
            map_symbol_to_tipo("§", "ATIVIDADE COMPLEMENTAR OPTATIVA"),
            "optativa_sem_crg",
        )

    def test_media_and_situacao_mapping(self) -> None:
        self.assertEqual(map_media_and_situacao("E", "APROVADO"), "EXC")
        self.assertEqual(map_media_and_situacao("B", "APROVADO"), "BOM")
        self.assertEqual(map_media_and_situacao("R", "APROVADO"), "REG")
        self.assertEqual(map_media_and_situacao("I", "REPROVADO"), "INS")
        self.assertEqual(map_media_and_situacao("S", "REPROVADO"), "SF")
        # Reprovado por faltas tendo conceito obtido
        self.assertEqual(map_media_and_situacao("R", "REPROVADO POR FALTAS"), "REG_RF")
        self.assertEqual(map_media_and_situacao("B", "REPROVADO POR FALTAS"), "BOM_RF")
        self.assertEqual(map_media_and_situacao("E", "REPROVADO POR FALTAS"), "EXC_RF")
        # Status sem nota fechada
        self.assertEqual(map_media_and_situacao("-", "MATRICULADO"), "CURSANDO")
        self.assertEqual(map_media_and_situacao("-", "DISPENSADO"), "DISP")
        self.assertEqual(map_media_and_situacao("-", "TRANCADO"), "TRANC")
        self.assertIsNone(map_media_and_situacao("-", "CANCELADO"))

    def test_odd_period_normalization(self) -> None:
        self.assertEqual(normalize_periodo_letivo("2019.3"), "2019.4")
        self.assertEqual(normalize_periodo_letivo("2021.1"), "2021.2")
        self.assertEqual(normalize_periodo_letivo("2021.3"), "2021.4")
        self.assertEqual(normalize_periodo_letivo("2025.3"), "2025.4")
        self.assertEqual(normalize_periodo_letivo("2026.2"), "2026.2")
        self.assertEqual(normalize_periodo_letivo("2026.4"), "2026.4")

    def test_clean_subject_name(self) -> None:
        raw = "ELETRONICA DIGITAL\nDocentes:\nNOME EXEMPLO - Titulacao: DOUTORADO"
        self.assertEqual(clean_subject_name(raw), "ELETRONICA DIGITAL")

    def test_extract_equivalencias_ch(self) -> None:
        sample = """
        Equivalências:
        Cumpriu EC01002 - CALCULO I (60h) através de MTIG003 - MATEMATICA I (90h)
        Cumpriu EC01036 - INTELIGENCIA COMPUTACIONAL (60h) através de EN05187 - IA (68h)
        """
        eq = extract_equivalencias_ch([sample])
        self.assertEqual(eq, {"MTIG003": 60, "EN05187": 60})


class TestProjectIntegrityAndLicense(unittest.TestCase):
    def test_spdx_headers_and_gpl_license(self) -> None:
        license_file = BASE_DIR / "LICENSE"
        self.assertTrue(license_file.exists(), "Arquivo LICENSE ausente!")
        license_text = license_file.read_text(encoding="utf-8")
        self.assertIn("GNU GENERAL PUBLIC LICENSE", license_text)
        self.assertIn("Version 3, 29 June 2007", license_text)

        notice_file = BASE_DIR / "NOTICE"
        self.assertTrue(notice_file.exists(), "Arquivo NOTICE ausente!")

        source_files = ["app.py", "parser_historico.py", "script.js", "style.css", "index.html"]
        for fname in source_files:
            content = (BASE_DIR / fname).read_text(encoding="utf-8")
            self.assertIn(
                "SPDX-License-Identifier: GPL-3.0-only",
                content,
                f"Cabeçalho SPDX GPL-3.0 ausente em {fname}",
            )

    def test_frontend_offline_and_dom_ids(self) -> None:
        html = (BASE_DIR / "index.html").read_text(encoding="utf-8")
        js = (BASE_DIR / "script.js").read_text(encoding="utf-8")

        self.assertNotIn("http://", html)
        self.assertNotIn("https://", html)

        ids_in_js = set(re.findall(r"getElementById\(['\"]([^'\"]+)['\"]\)", js))
        ids_in_html = set(re.findall(r"id=['\"]([^'\"]+)['\"]", html))
        self.assertEqual(ids_in_js - ids_in_html, set())

    def test_example_json_schema(self) -> None:
        example_path = BASE_DIR / "examples" / "historico-exemplo.json"
        self.assertTrue(example_path.exists())
        payload = json.loads(example_path.read_text(encoding="utf-8"))
        self.assertIn("curso_config", payload)
        self.assertIn("disciplinas", payload)
        self.assertGreater(len(payload["disciplinas"]), 0)

    def test_offline_http_server(self) -> None:
        handler = partial(CalculadoraOfflineHandler, directory=str(BASE_DIR))
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            health = json.loads(
                urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health").read().decode("utf-8")
            )
            self.assertEqual(health, {"status": "ok", "offline": True})

            req = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/parse-pdf",
                data=b"not a pdf",
                headers={"Content-Type": "application/pdf"},
                method="POST",
            )
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(req)
            self.assertEqual(ctx.exception.code, 400)
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    unittest.main()
