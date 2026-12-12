# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Lucas Samuel Santiago Camelo (@lucasamsc)

import argparse
import io
import json
import re
import unicodedata
from pathlib import Path
from typing import Any, BinaryIO, Dict, List, Optional, Union

import pdfplumber


def normalize_text(text: Any) -> str:
    """Remove acentos, converte para maiúsculas e normaliza espaços."""
    if text is None:
        return ""
    s = unicodedata.normalize("NFD", str(text))
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return " ".join(s.upper().split())


def parse_hours(raw_value: Any) -> int:
    """Extrai o valor inteiro de horas de uma célula como '60', '3360 h', etc."""
    if raw_value is None:
        return 0
    match = re.search(r"\d+", str(raw_value))
    return int(match.group(0)) if match else 0


def normalize_periodo_letivo(raw_periodo: Any) -> str:
    """
    Converte períodos intensivos ímpares da UFPA para o período letivo regular seguinte,
    onde são contabilizados oficialmente no CRPL:
      YYYY.1 -> YYYY.2
      YYYY.3 -> YYYY.4
    """
    periodo = str(raw_periodo or "").strip()
    match = re.match(r"^(\d{4})\.([13])$", periodo)
    if match:
        ano = match.group(1)
        next_sem = "2" if match.group(2) == "1" else "4"
        return f"{ano}.{next_sem}"
    return periodo


def clean_subject_name(raw_component: Any) -> str:
    """Remove informações de Docente(s)/Titulação e normaliza quebras de linha."""
    if raw_component is None:
        return ""
    text = str(raw_component).strip()
    parts = re.split(r"\bDocentes?\s*:", text, maxsplit=1, flags=re.IGNORECASE)
    name = parts[0]
    return " ".join(name.split())


def is_extensao_name(norm_name: str) -> bool:
    return "EXTENSAO" in norm_name


def is_complementar_name(norm_name: str) -> bool:
    return (
        "ATIVIDADES COMPLEMENTARES" in norm_name
        or "ATIVIDADE COMPLEMENTAR" in norm_name
    )


def map_symbol_to_tipo(simbolo: str, subject_name: str) -> str:
    """
    Converte o símbolo do componente curricular do SIGAA/UFPA em tipo_disciplina:
      (vazio) -> Comp. Obrigatório -> 'obrigatoria'
      *       -> Comp. Optativo -> 'optativa'
      e       -> Comp. Equivalente a Obrig. -> 'obrigatoria'
      &       -> Comp. Equivalente a Optativo -> 'optativa'
      #       -> Comp. Eletivo -> 'eletiva'
      @       -> Ativ. Obrigatória -> 'extensao' / 'complementar' (sem CRG) ou 'obrigatoria'
      §       -> Ativ. Optativa -> 'optativa_sem_crg' (se extensão/comp.) ou 'optativa'
    """
    sym = (simbolo or "").strip()
    norm_name = normalize_text(subject_name)
    ext = is_extensao_name(norm_name)
    comp = is_complementar_name(norm_name)

    if sym in ("*", "&"):
        return "optativa"
    if sym == "#":
        return "eletiva"
    if sym == "§":
        if ext or comp:
            return "optativa_sem_crg"
        return "optativa"
    if sym == "@":
        if ext:
            return "extensao"
        if comp:
            return "complementar"
        return "obrigatoria"

    # Vazio ('') ou 'e' (Comp. Equivalente a Obrig.) ou fallback
    if ext:
        return "extensao"
    if comp:
        return "complementar"
    return "obrigatoria"


def map_media_and_situacao(raw_media: Any, raw_situacao: Any) -> Optional[str]:
    """
    Converte a coluna Média e Situação no conceito da calculadora.
    - Quando Situação é REPROVADO (ex: REPROVADO POR FALTAS) mas Média é E, B ou R,
      retorna EXC_RF, BOM_RF ou REG_RF (entra no CRG com a nota obtida, mas não integraliza CH).
    - Retorna None caso a linha deva ser ignorada (ex: matrícula cancelada/excluída).
    """
    media = normalize_text(raw_media)
    situacao = normalize_text(raw_situacao)

    # Caso a matrícula tenha sido cancelada/excluída/indeferida, ignora a linha
    if any(tok in situacao for tok in ("CANCELAD", "EXCLUID", "INDEFERID")):
        return None

    is_reprovado = "REPROVAD" in situacao

    # Conceitos diretos na coluna Média do SIGAA
    if media in ("E", "EXC", "EXCELENTE"):
        return "EXC_RF" if is_reprovado else "EXC"
    if media in ("B", "BOM"):
        return "BOM_RF" if is_reprovado else "BOM"
    if media in ("R", "REG", "REGULAR"):
        return "REG_RF" if is_reprovado else "REG"
    if media in ("I", "INS", "INSUFICIENTE"):
        return "INS"
    if media in ("S", "SF", "SA"):
        return "SF"

    # Quando Média está vazia ou '-' / '--' / '---', usa Situação como apoio
    if media in ("", "-", "--", "---"):
        if "TRANC" in situacao or situacao == "NC":
            return "TRANC"
        if any(tok in situacao for tok in ("DISPENS", "APROVEIT", "CUMPRIU")):
            return "DISP"
        if any(tok in situacao for tok in ("MATRICULAD", "CURSANDO", "EM ESPERA", "AGUARDANDO")):
            return "CURSANDO"
        if is_reprovado:
            if "FALTA" in situacao or "FREQ" in situacao:
                return "SF"
            return "INS"

    return None


def _is_subjects_table_header(row: List[Any]) -> bool:
    norm_cells = [normalize_text(c) for c in row if c is not None]
    joined = " | ".join(norm_cells)
    return (
        "COMPONENTE CURRICULAR" in joined
        and "CH" in norm_cells
        and ("MEDIA" in norm_cells or "SITUACAO" in norm_cells)
    )


def _extract_subjects_from_table(
    table: List[List[Any]],
    accumulated: List[Dict[str, Any]],
) -> None:
    """Extrai disciplinas da tabela da página atual, tratando continuações entre páginas."""
    if not table or not _is_subjects_table_header(table[0]):
        return

    header = [normalize_text(c) for c in table[0]]
    num_cols = len(header)

    idx_ch = next((i for i, h in enumerate(header) if h == "CH"), 4)
    idx_media = next((i for i, h in enumerate(header) if "MEDIA" in h), num_cols - 2)
    idx_situacao = next((i for i, h in enumerate(header) if "SITUACAO" in h), num_cols - 1)

    for row in table[1:]:
        if not row or len(row) <= idx_ch:
            continue

        periodo = str(row[0] or "").strip()

        if idx_ch >= 4:
            simbolo = str(row[1] or "").strip()
            codigo = str(row[2] or "").strip()
            raw_comp = row[3]
        elif idx_ch == 3:
            simbolo = ""
            codigo = str(row[1] or "").strip()
            raw_comp = row[2]
        else:
            continue

        raw_media = row[idx_media] if idx_media < len(row) else ""
        raw_situacao = row[idx_situacao] if idx_situacao < len(row) else ""

        # Linha órfã de quebra de página (continuação da última disciplina da página anterior)
        if not periodo and not codigo:
            if accumulated:
                prev = accumulated[-1]
                if raw_comp and not re.match(r"^\s*Docentes?\s*:", str(raw_comp), re.I):
                    extra_name = clean_subject_name(raw_comp)
                    if extra_name and normalize_text(extra_name) not in normalize_text(prev["disciplina"]):
                        prev["disciplina"] = f"{prev['disciplina']} {extra_name}".strip()
                extra_sit = str(raw_situacao or "").strip()
                if extra_sit:
                    merged_sit = f"{prev.get('_raw_situacao', '')} {extra_sit}".strip()
                    prev["_raw_situacao"] = merged_sit
                    updated_concept = map_media_and_situacao(prev.get("_raw_media", ""), merged_sit)
                    if updated_concept is not None:
                        prev["conceito"] = updated_concept
            continue

        # Ignora registros do ENADE ou sem carga horária
        if normalize_text(codigo) == "ENADE":
            continue

        ch = parse_hours(row[idx_ch])
        if ch <= 0:
            continue

        disciplina = clean_subject_name(raw_comp)
        if not disciplina:
            continue

        conceito = map_media_and_situacao(raw_media, raw_situacao)
        if conceito is None:
            continue

        tipo_disciplina = map_symbol_to_tipo(simbolo, disciplina)

        periodo_oficial = normalize_periodo_letivo(periodo)

        accumulated.append(
            {
                "ano_periodo": periodo_oficial,
                "codigo": codigo,
                "disciplina": disciplina,
                "carga_horaria": ch,
                "conceito": conceito,
                "tipo_disciplina": tipo_disciplina,
                "simbolo": simbolo,
                "_raw_media": str(raw_media or ""),
                "_raw_situacao": str(raw_situacao or ""),
            }
        )


def _extract_course_ch_from_table(table: List[List[Any]]) -> Optional[Dict[str, int]]:
    """
    Lê o quadro 'Carga Horária Integralizada/Pendente' do PDF
    e retorna {'obrig_ch': ..., 'opt_ch': ...} a partir da linha 'Exigido'.
    """
    if not table or len(table) < 2:
        return None

    col_header_idx = None
    for idx, row in enumerate(table):
        norm_row = [normalize_text(c) for c in row]
        if any("OBRIGATORIA" in c for c in norm_row) and any("OPTATIV" in c for c in norm_row):
            col_header_idx = idx
            break

    if col_header_idx is None:
        return None

    headers = [normalize_text(c) for c in table[col_header_idx]]
    idx_obrig = next((i for i, h in enumerate(headers) if "OBRIGATORIA" in h), None)
    idx_opt = next((i for i, h in enumerate(headers) if "OPTATIV" in h), None)
    idx_ext = next((i for i, h in enumerate(headers) if "EXTENSAO" in h), None)
    idx_comp = next((i for i, h in enumerate(headers) if "COMPLEMENTAR" in h), None)

    for row in table[col_header_idx + 1 :]:
        if not row:
            continue
        row_label = normalize_text(row[0])
        if "EXIGID" in row_label:
            obrig = parse_hours(row[idx_obrig]) if idx_obrig is not None and idx_obrig < len(row) else 0
            ext = parse_hours(row[idx_ext]) if idx_ext is not None and idx_ext < len(row) else 0
            comp = parse_hours(row[idx_comp]) if idx_comp is not None and idx_comp < len(row) else 0
            opt = parse_hours(row[idx_opt]) if idx_opt is not None and idx_opt < len(row) else 0
            return {
                "obrig_ch": obrig + ext + comp,
                "opt_ch": opt,
            }

    return None


def extract_equivalencias_ch(raw_pages_text: List[str]) -> Dict[str, int]:
    """
    Extrai da seção 'Equivalências:' a carga horária que cada componente equivalente
    efetivamente integraliza na estrutura curricular do curso.
    Exemplo no PDF do SIGAA:
      'Cumpriu EC01002 - CALCULO I (60h) através de MTIG003 - MATEMATICA I PARA GEOCIENCIAS (90h)'
      -> {'MTIG003': 60}
    """
    eq_map: Dict[str, int] = {}
    line_pattern = re.compile(
        r"CUMPRIU\s+([A-Z0-9]+)\s*-\s*.+?\((\d+)\s*H\)\s*ATRAVES\s+DE\s+(.+)",
        re.IGNORECASE,
    )
    source_pattern = re.compile(r"\b([A-Z]{2,}[A-Z0-9]*\d+)\s*-\s*[^()]+?\((\d+)\s*H\)")

    for page_text in raw_pages_text:
        for raw_line in (page_text or "").splitlines():
            norm_line = normalize_text(raw_line)
            match = line_pattern.search(norm_line)
            if not match:
                continue
            target_ch = int(match.group(2))
            rhs = match.group(3)
            sources = source_pattern.findall(rhs)
            if len(sources) == 1:
                src_code = sources[0][0]
                eq_map[src_code] = target_ch
            elif len(sources) > 1:
                # Se N disciplinas juntas cumpriram 1 componente de target_ch horas,
                # atribui target_ch à primeira e 0 às demais para somar exato na integralização.
                eq_map[sources[0][0]] = target_ch
                for extra_code, _ in sources[1:]:
                    eq_map[extra_code] = 0

    return eq_map


def parse_historico_pdf(source: Union[str, Path, bytes, BinaryIO]) -> Dict[str, Any]:
    """
    Extrai os componentes curriculares cursados/cursando, equivalências e CH exigida do curso
    a partir de um PDF de Histórico Acadêmico do SIGAA/UFPA.
    """
    if isinstance(source, (bytes, bytearray)):
        pdf_input: Union[str, Path, BinaryIO] = io.BytesIO(source)
    else:
        pdf_input = source

    disciplinas: List[Dict[str, Any]] = []
    curso_config: Optional[Dict[str, int]] = None
    raw_pages_text: List[str] = []
    found_subjects_section = False

    with pdfplumber.open(pdf_input) as pdf:
        for page in pdf.pages:
            raw_text = page.extract_text() or ""
            raw_pages_text.append(raw_text)
            page_text = normalize_text(raw_text)
            if "COMPONENTES CURRICULARES CURSADOS/CURSANDO" in page_text:
                found_subjects_section = True

            tables = page.extract_tables() or []
            for table in tables:
                if _is_subjects_table_header(table[0] if table else []):
                    found_subjects_section = True
                    _extract_subjects_from_table(table, disciplinas)
                else:
                    ch_info = _extract_course_ch_from_table(table)
                    if ch_info is not None:
                        curso_config = ch_info

    if not found_subjects_section and not disciplinas:
        raise ValueError(
            "Não foi encontrada a tabela 'Componentes Curriculares Cursados/Cursando' no PDF enviado. "
            "Verifique se o arquivo é um Histórico Acadêmico válido emitido pelo SIGAA/UFPA."
        )

    equivalencias_ch = extract_equivalencias_ch(raw_pages_text)
    completed_concepts = {"EXC", "BOM", "REG", "DISP"}

    for item in disciplinas:
        item.pop("_raw_media", None)
        item.pop("_raw_situacao", None)
        cod = item.get("codigo", "")
        if cod in equivalencias_ch and item.get("conceito") in completed_concepts:
            eq_ch = equivalencias_ch[cod]
            if eq_ch != item["carga_horaria"]:
                item["ch_integralizacao"] = eq_ch

    return {
        "curso_config": curso_config or {"obrig_ch": 0, "opt_ch": 0},
        "disciplinas": disciplinas,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Extrai disciplinas e CH exigida de um Histórico Acadêmico PDF do SIGAA/UFPA."
    )
    parser.add_argument("pdf", help="Caminho para o arquivo PDF do histórico")
    parser.add_argument("-o", "--output", help="Arquivo JSON de saída (opcional)")
    parser.add_argument(
        "--apenas-lista",
        action="store_true",
        help="Exporta apenas o array de disciplinas (formato legado)",
    )
    args = parser.parse_args()

    result = parse_historico_pdf(args.pdf)
    payload: Any = result["disciplinas"] if args.apenas_lista else result
    json_str = json.dumps(payload, ensure_ascii=False, indent=2)

    if args.output:
        Path(args.output).write_text(json_str, encoding="utf-8")
        print(
            f"Extraídas {len(result['disciplinas'])} disciplinas para '{args.output}' "
            f"(CH Obrig: {result['curso_config']['obrig_ch']}h | CH Opt: {result['curso_config']['opt_ch']}h)."
        )
    else:
        print(json_str)


if __name__ == "__main__":
    main()
