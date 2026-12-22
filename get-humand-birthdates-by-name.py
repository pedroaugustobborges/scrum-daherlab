"""
get-humand-birthdates-by-name.py
=================================
Busca datas de nascimento na Humand para uma lista de nomes fornecida.

Estratégia de correspondência:
  - Normaliza os nomes (minúsculas + remove acentos + Ç→C)
  - Compara o nome completo normalizado do alvo com
    firstName + " " + lastName de cada usuário Humand
  - Apenas correspondências exatas (após normalização) são aceitas

Requisitos:
    pip install requests python-dotenv

Saída:
    humand_birthdates_by_name.csv
"""

import csv
import os
import time
import unicodedata
from datetime import datetime, date

import requests
from dotenv import load_dotenv

# ---------------------------------------------------------------------------
# Configuração
# ---------------------------------------------------------------------------

load_dotenv()

HUMAND_AUTH     = os.getenv("HUMAND_AUTH", "Basic ODQwNDU3NjpqMVdzTDVwRnB5QlgteEhHTjNtMDNWc3djSDJMTFhYMg==")
HUMAND_BASE_URL = "https://api-prod.humand.co/public/api/v1"

PAGE_LIMIT = 50
DELAY_S    = 0.15

CSV_FILE = "humand_birthdates_by_name.csv"

# ---------------------------------------------------------------------------
# Nomes alvo
# ---------------------------------------------------------------------------

TARGET_NAMES = [
    "Pricila Paula da Silva",
    "Maria Eduarda Miulky da Luz Santos",
    "Wanessa Gomes de Sousa",
    "HANNA ADRIELLY PEREIRA DA SILVA",
    "Mariana Rocha",
    "Ludmylla Eterna Santos",
    "Rafaella Fagundes dos Santos",
    "TIAGO DE JESUS BATISTA",
    "Raul Cirqueira",
    "Julia Nunes Cruvinel",
    "Juliana de Cassia Brum",
    "ALLAN ALUISIO IRINEU DE LIMA",
    "Lorrane Augusto Alves",
    "TATIANE CARDOSO NOGUEIRA",
    "ANDRESSA BARCELOS DE OLIVEIRA",
    "Pedro Augusto Barbosa Borges",
    "Jessica Almeida do Nascimento",
    "Ana Carolina Nunes Monteiro",
    "Renata Moiana Da Costa",
    "Diego Batista da Silva",
    "Bruno Lima",
    "Ingrid Alves Martins",
    "Alline Correa Borges de Mendonça",
    "JOSIELE JANUARIO LEITE",
    "Luanna Unidade",
    "KIMBERLY NEPONUCENO DE SOUZA",
    "Morgana Santos Peixoto",
    "Dienifer Alves Araujo",
    "Daniela Elias Nascimento",
    "IRANILDO TEIXEIRA MARINHO",
    "Shamara Costa Martins",
    "CRISTIANE VIEIRA DIAS",
    "VIVIANE TAVARES FERREIRA",
    "Ana Karolina Oliveira Barros",
    "AMANDA DOMINGOS PEREIRA",
    "Anna Julia Felipe Mendes",
    "LUCIANO JOAO DE FREITAS",
    "WANESSA DE OLIVEIRA CORREIA",
    "KAROLINE ROCHA VITORIENSE",
    "ZIUMA LOPES BRITO NATAL",
    "Rayanne Pereira de Sousa",
    "Rafaela Veloso de Miranda Guedes",
    "CARLA THAIS MOREIRA DOS SANTOS",
    "Thays Silva Vieira",
    "Regiane Borges",
    "Geovana Miranda de Lima",
    "Antonio Venilson Gomes Filho",
    "JULIANA VANUZZI ANDRADE",
    "SUMAIA GEISA TEIXEIRA COELHO",
    "Vitoria Pini Oliveira",
    "Ana Caroline Feitoza Gomes",
    "Jullyana Marçal Vieira",
    "Pedro Ivo Lima Muniz",
    "DANIELLE JAQUES MODESTO",
    "Luanna Ramos de Sousa",
    "Sabrina Rodrigues Sato",
    "IGOR ALEXANDRE ALMEIDA DE SOUZA",
    "Samira da Silva Bouty",
    "RAFAEL DE SOUSA ARRELARO",
    "Pedro Augusto",
    "Rayssa Rodrigues de Souza",
]


# ---------------------------------------------------------------------------
# Utilitário de normalização
# ---------------------------------------------------------------------------

def normalize(text: str) -> str:
    """
    Remove acentos e Ç (via decomposição NFD + filtro de diacríticos),
    converte para minúsculas e elimina espaços extras.

    Exemplos:
      "JOÃO"      → "joao"
      "Ç / ç"     → "c / c"
      "Marçal"    → "marcal"
      "Ação"      → "acao"
    """
    nfd = unicodedata.normalize("NFD", text)
    sem_diacriticos = "".join(c for c in nfd if unicodedata.category(c) != "Mn")
    return sem_diacriticos.lower().strip()


# ---------------------------------------------------------------------------
# Passo 1 — Coleta todos os usuários da Humand
# ---------------------------------------------------------------------------

def fetch_all_humand_users() -> list[dict]:
    url     = f"{HUMAND_BASE_URL}/users"
    headers = {"Authorization": HUMAND_AUTH}
    all_users: list[dict] = []
    page = 1

    print("=" * 60)
    print("PASSO 1 — Coletando todos os usuários da Humand...")
    print(f"Endpoint: {url}")
    print()

    while True:
        response = requests.get(
            url,
            headers=headers,
            params={"page": page, "limit": PAGE_LIMIT},
            timeout=30,
        )

        if response.status_code == 401:
            print("  ERRO 401 — Token inválido. Verifique HUMAND_AUTH no .env")
            raise SystemExit(1)

        if response.status_code == 429:
            print("  AVISO 429 — Rate limit. Aguardando 5s...")
            time.sleep(5)
            continue

        if not response.ok:
            print(f"  ERRO {response.status_code}: {response.text[:300]}")
            response.raise_for_status()

        data        = response.json()
        users       = data.get("users", [])
        total       = data.get("count", 0)
        total_pages = -(-total // PAGE_LIMIT)

        all_users.extend(users)
        print(f"  Página {page}/{total_pages} — {len(all_users)}/{total} usuários coletados")

        if len(users) < PAGE_LIMIT:
            break

        page += 1
        time.sleep(DELAY_S)

    print(f"\nTotal coletado: {len(all_users)} usuários\n")
    return all_users


# ---------------------------------------------------------------------------
# Passo 2 — Constrói índice: nome normalizado → dados do usuário
# ---------------------------------------------------------------------------

def build_name_lookup(humand_users: list[dict]) -> dict[str, dict]:
    """
    Retorna { nome_normalizado: user_dict }.
    Em caso de dois usuários com nome normalizado idêntico, mantém o primeiro.
    """
    lookup: dict[str, dict] = {}
    for user in humand_users:
        first = user.get("firstName") or ""
        last  = user.get("lastName")  or ""
        full  = f"{first} {last}".strip()
        key   = normalize(full)
        if key and key not in lookup:
            lookup[key] = user
    return lookup


# ---------------------------------------------------------------------------
# Passo 3 — Cruza os nomes alvo com o índice
# ---------------------------------------------------------------------------

def build_rows(target_names: list[str], lookup: dict[str, dict]) -> list[dict]:
    rows: list[dict] = []
    matched = 0

    print("=" * 60)
    print("PASSO 2 — Cruzando nomes...")
    print()

    for name in target_names:
        key  = normalize(name)
        user = lookup.get(key)

        if user:
            matched += 1
            first     = user.get("firstName") or ""
            last      = user.get("lastName")  or ""
            birthdate = user.get("birthdate") or ""

            birth_month = birth_day = birth_month_name = age = ""
            if birthdate:
                try:
                    bd               = datetime.strptime(birthdate, "%Y-%m-%d").date()
                    birth_month      = str(bd.month).zfill(2)
                    birth_day        = str(bd.day).zfill(2)
                    birth_month_name = bd.strftime("%B")
                    today            = date.today()
                    age              = str(
                        today.year - bd.year
                        - ((today.month, today.day) < (bd.month, bd.day))
                    )
                except ValueError:
                    pass

            status = "encontrado"
            print(f"  ✓  {name!r:50s}  →  {first} {last}  ({birthdate or 'sem data'})")
        else:
            birth_month = birth_day = birth_month_name = age = ""
            birthdate   = ""
            first = last = ""
            status = "nao encontrado"
            print(f"  ✗  {name!r}")

        rows.append({
            "name_input":       name,
            "full_name_humand": f"{first} {last}".strip(),
            "birthdate":        birthdate,
            "birth_month":      birth_month,
            "birth_day":        birth_day,
            "birth_month_name": birth_month_name,
            "age":              age,
            "email":            user.get("email") or "" if user else "",
            "humand_status":    user.get("status") or "" if user else "",
            "match_status":     status,
        })

    print(f"\nCorrespondências exatas: {matched}/{len(target_names)}")

    not_found = [r["name_input"] for r in rows if r["match_status"] == "nao encontrado"]
    if not_found:
        print(f"\nNão encontrados ({len(not_found)}):")
        for n in not_found:
            print(f"  • {n}")

    return rows


# ---------------------------------------------------------------------------
# Passo 4 — Exporta CSV
# ---------------------------------------------------------------------------

def export_csv(rows: list[dict], filename: str) -> None:
    fieldnames = [
        "name_input",
        "full_name_humand",
        "birthdate",
        "birth_month",
        "birth_day",
        "birth_month_name",
        "age",
        "email",
        "humand_status",
        "match_status",
    ]
    with open(filename, mode="w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    found    = sum(1 for r in rows if r["match_status"] == "encontrado")
    no_birth = sum(1 for r in rows if r["match_status"] == "encontrado" and not r["birthdate"])

    print(f"\nSalvo: '{filename}'")
    print(f"  Total de nomes:            {len(rows)}")
    print(f"  Encontrados na Humand:     {found}")
    print(f"  Não encontrados:           {len(rows) - found}")
    print(f"  Encontrados sem data nasc: {no_birth}")


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    humand_users = fetch_all_humand_users()

    print("=" * 60)
    print("Construindo índice de nomes normalizados...")
    lookup = build_name_lookup(humand_users)
    print(f"Índice com {len(lookup)} nomes únicos.\n")

    rows = build_rows(TARGET_NAMES, lookup)
    export_csv(rows, CSV_FILE)

    print("\n" + "=" * 60)
    print(f"Pronto! Arquivo: '{CSV_FILE}'")
    print("=" * 60)


if __name__ == "__main__":
    main()
