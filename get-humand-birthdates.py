"""
get-humand-birthdates.py
========================
Exporta a data de nascimento dos usuários do Supabase, buscando os dados
na Humand pelo CPF (employee_internal_id).

Estratégia (eficiente):
  1. Busca primeiro os 59 perfis do Supabase que têm CPF registrado.
  2. Pagina a API da Humand coletando apenas os usuários cujo
     `employeeInternalId` bate com algum CPF do Supabase.
  3. Para assim que todos os 59 forem encontrados — sem precisar varrer
     os 20.000+ registros restantes.

Requisitos:
    pip install requests python-dotenv

Saída:
    humand_birthdates.csv
"""

import csv
import os
import sys
import time
from datetime import datetime, date

import requests
from dotenv import load_dotenv

# ---------------------------------------------------------------------------
# Configuração
# ---------------------------------------------------------------------------

load_dotenv()

HUMAND_AUTH     = os.getenv("HUMAND_AUTH", "Basic ODQwNDU3NjpqMVdzTDVwRnB5QlgteEhHTjNtMDNWc3djSDJMTFhYMg==")
HUMAND_BASE_URL = "https://api-prod.humand.co/public/api/v1"

SUPABASE_URL         = os.getenv("VITE_SUPABASE_URL", "")
SUPABASE_SERVICE_KEY = os.getenv("VITE_SUPABASE_SERVICE_ROLE_KEY", "")

PAGE_LIMIT = 50    # máximo aceito pela API Humand por página
DELAY_S    = 0.15  # pausa entre páginas para evitar rate limit

CSV_FILE = "humand_birthdates.csv"

# ---------------------------------------------------------------------------
# Passo 1 — Supabase: busca todos os perfis com CPF registrado
# ---------------------------------------------------------------------------

def fetch_supabase_profiles() -> dict[str, str]:
    """
    Retorna { cpf: full_name } para todos os perfis com employee_internal_id.
    Executado PRIMEIRO para servir de filtro na busca da Humand.
    """
    if not SUPABASE_URL or not SUPABASE_SERVICE_KEY:
        print("ERRO — Credenciais do Supabase não encontradas no .env.")
        sys.exit(1)

    print("=" * 60)
    print("PASSO 1 — Buscando perfis no Supabase...")

    url     = f"{SUPABASE_URL}/rest/v1/profiles"
    headers = {
        "apikey":        SUPABASE_SERVICE_KEY,
        "Authorization": f"Bearer {SUPABASE_SERVICE_KEY}",
        "Accept":        "application/json",
    }
    params = {
        "select":               "full_name,employee_internal_id",
        "employee_internal_id": "not.is.null",
    }

    response = requests.get(url, headers=headers, params=params, timeout=30)

    if not response.ok:
        print(f"  ERRO {response.status_code}: {response.text[:300]}")
        sys.exit(1)

    rows = response.json()
    cpf_to_name: dict[str, str] = {
        row["employee_internal_id"]: row.get("full_name") or ""
        for row in rows
        if row.get("employee_internal_id")
    }

    print(f"  {len(cpf_to_name)} perfis com CPF registrado encontrados.")
    print()
    return cpf_to_name


# ---------------------------------------------------------------------------
# Passo 2 — Humand: pagina e coleta apenas os usuários do Supabase
# ---------------------------------------------------------------------------

def fetch_humand_users_filtered(target_cpfs: set[str]) -> list[dict]:
    """
    Pagina GET /public/api/v1/users e retorna apenas os usuários cujo
    `employeeInternalId` está em `target_cpfs`.
    Para assim que todos forem encontrados, economizando requisições.
    """
    url     = f"{HUMAND_BASE_URL}/users"
    headers = {"Authorization": HUMAND_AUTH}

    found:     list[dict] = []
    remaining: set[str]   = set(target_cpfs)
    page = 1

    print("=" * 60)
    print(f"PASSO 2 — Buscando {len(target_cpfs)} usuários na Humand...")
    print(f"Endpoint: {url}")
    print()

    while remaining:
        response = requests.get(
            url,
            headers=headers,
            params={"page": page, "limit": PAGE_LIMIT},
            timeout=30,
        )

        if response.status_code == 401:
            print("  ERRO 401 — Token inválido. Verifique HUMAND_AUTH no .env")
            sys.exit(1)

        if response.status_code == 429:
            print("  AVISO 429 — Rate limit. Aguardando 5s...")
            time.sleep(5)
            continue

        if not response.ok:
            print(f"  ERRO {response.status_code}: {response.text[:300]}")
            response.raise_for_status()

        data  = response.json()
        users = data.get("users", [])
        total = data.get("count", 0)

        matched_this_page = 0
        for user in users:
            cpf = user.get("employeeInternalId") or ""
            if cpf in remaining:
                found.append(user)
                remaining.discard(cpf)
                matched_this_page += 1

        print(
            f"  Página {page}/{-(-total // PAGE_LIMIT)}: "
            f"+{matched_this_page} encontrados | "
            f"Total: {len(found)}/{len(target_cpfs)} | "
            f"Faltam: {len(remaining)}"
        )

        # Para se já achou todos
        if not remaining:
            print(f"\n  → Todos os {len(target_cpfs)} usuários encontrados. Parando.")
            break

        # Para se chegou na última página
        if len(users) < PAGE_LIMIT:
            break

        page += 1
        time.sleep(DELAY_S)

    if remaining:
        print(f"\n  AVISO — {len(remaining)} CPF(s) não encontrados na Humand:")
        for cpf in sorted(remaining):
            print(f"    • {cpf}")

    print(f"\nTotal encontrado: {len(found)} usuários\n")
    return found


# ---------------------------------------------------------------------------
# Passo 3 — Constrói as linhas do CSV
# ---------------------------------------------------------------------------

def build_rows(humand_users: list[dict], cpf_to_name: dict[str, str]) -> list[dict]:
    rows: list[dict] = []

    for user in humand_users:
        cpf       = user.get("employeeInternalId") or ""
        birthdate = user.get("birthdate") or ""
        first     = user.get("firstName") or ""
        last      = user.get("lastName") or ""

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

        rows.append({
            "full_name":         cpf_to_name.get(cpf, ""),
            "full_name_humand":  f"{first} {last}".strip(),
            "cpf":               cpf,
            "email":             user.get("email") or "",
            "birthdate":         birthdate,
            "birth_month":       birth_month,
            "birth_day":         birth_day,
            "birth_month_name":  birth_month_name,
            "age":               age,
            "hiring_date":       user.get("hiringDate") or "",
            "humand_status":     user.get("status") or "",
        })

    # Ordena por mês/dia (ordem de aniversários no calendário)
    rows.sort(key=lambda r: (r["birth_month"] or "99", r["birth_day"] or "99"))
    return rows


# ---------------------------------------------------------------------------
# Passo 4 — Exporta para CSV
# ---------------------------------------------------------------------------

def export_csv(rows: list[dict], filename: str) -> None:
    if not rows:
        print("Nenhum dado para exportar.")
        return

    fieldnames = [
        "full_name",
        "full_name_humand",
        "cpf",
        "email",
        "birthdate",
        "birth_month",
        "birth_day",
        "birth_month_name",
        "age",
        "hiring_date",
        "humand_status",
    ]

    with open(filename, mode="w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    with_birth = sum(1 for r in rows if r["birthdate"])
    no_birth   = sum(1 for r in rows if not r["birthdate"])

    print(f"Salvo: '{filename}'")
    print(f"  Total de usuários:       {len(rows)}")
    print(f"  Com data de nascimento:  {with_birth}")
    print(f"  Sem data de nascimento:  {no_birth}")


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    # 1. Supabase primeiro — define quem nos interessa
    cpf_to_name = fetch_supabase_profiles()
    if not cpf_to_name:
        print("Nenhum perfil com CPF encontrado no Supabase.")
        sys.exit(1)

    # 2. Humand — busca só esses usuários, para cedo
    humand_users = fetch_humand_users_filtered(set(cpf_to_name.keys()))

    # 3. Monta linhas
    rows = build_rows(humand_users, cpf_to_name)

    # 4. CSV
    export_csv(rows, CSV_FILE)

    print("\n" + "=" * 60)
    print(f"Pronto! Dados exportados para '{CSV_FILE}'")
    print("=" * 60)


if __name__ == "__main__":
    main()
