-- =============================================================
-- add_birthdates_to_profiles.sql
-- Adds a `birthdate` column to the profiles table and populates
-- it for all users matched via employee_internal_id (CPF).
-- Run in: Supabase → SQL Editor
-- =============================================================

-- Step 1: Add column (safe — does nothing if it already exists)
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS birthdate DATE;

-- Step 2: Update each user by CPF
UPDATE profiles SET birthdate = '2002-01-12' WHERE employee_internal_id = '06038481176'; -- Renata Santos
UPDATE profiles SET birthdate = '1978-01-27' WHERE employee_internal_id = '86293400100'; -- Elmival Rosa
UPDATE profiles SET birthdate = '1999-02-05' WHERE employee_internal_id = '70488951100'; -- Vitoria Batista de Souza Rezende
UPDATE profiles SET birthdate = '1988-02-08' WHERE employee_internal_id = '01849752125'; -- Ana Kenes
UPDATE profiles SET birthdate = '1987-02-09' WHERE employee_internal_id = '02942030100'; -- Leonan Tavares
UPDATE profiles SET birthdate = '1999-02-10' WHERE employee_internal_id = '05485743161'; -- Rafael Ferreira de Oliveira Costa
UPDATE profiles SET birthdate = '1990-02-12' WHERE employee_internal_id = '01855194155'; -- Dennislaine Alves Lima Dantas
UPDATE profiles SET birthdate = '1998-03-06' WHERE employee_internal_id = '70761047174'; -- Gabriel Isaque
UPDATE profiles SET birthdate = '1997-03-06' WHERE employee_internal_id = '05920182105'; -- Giordanny Marciano Moreno
UPDATE profiles SET birthdate = '1975-03-15' WHERE employee_internal_id = '13172120880'; -- Luciano João de Freitas
UPDATE profiles SET birthdate = '1997-03-17' WHERE employee_internal_id = '70409982113'; -- Matheus Miranda
UPDATE profiles SET birthdate = '1993-03-19' WHERE employee_internal_id = '04346364101'; -- Josue Piris de Paula
UPDATE profiles SET birthdate = '1991-04-05' WHERE employee_internal_id = '96666617215'; -- Jefferson Pinto Barbosa Junior
UPDATE profiles SET birthdate = '1985-04-07' WHERE employee_internal_id = '01136400133'; -- Elinne Dantas
UPDATE profiles SET birthdate = '2002-04-10' WHERE employee_internal_id = '02106462174'; -- Arthur Araujo
UPDATE profiles SET birthdate = '1988-04-12' WHERE employee_internal_id = '02450929193'; -- Ana Freitas
UPDATE profiles SET birthdate = '1999-04-15' WHERE employee_internal_id = '01038148170'; -- Manoel Silva
UPDATE profiles SET birthdate = '1996-04-18' WHERE employee_internal_id = '03954764377'; -- Igor Chaves
UPDATE profiles SET birthdate = '1996-04-23' WHERE employee_internal_id = '04284989146'; -- Raul Cirqueira
UPDATE profiles SET birthdate = '1992-04-25' WHERE employee_internal_id = '04394253101'; -- Mariana Rocha
UPDATE profiles SET birthdate = '1989-05-01' WHERE employee_internal_id = '02206968100'; -- Janio Souza
UPDATE profiles SET birthdate = '1989-05-09' WHERE employee_internal_id = '02515379192'; -- Hakhayomma
UPDATE profiles SET birthdate = '2003-05-12' WHERE employee_internal_id = '75283336115'; -- Horyon
UPDATE profiles SET birthdate = '1996-05-23' WHERE employee_internal_id = '70102734135'; -- Aline Reis
UPDATE profiles SET birthdate = '1990-05-24' WHERE employee_internal_id = '03713139105'; -- Carlos Fernandes
UPDATE profiles SET birthdate = '1991-05-31' WHERE employee_internal_id = '03723880193'; -- Pedro Borges
UPDATE profiles SET birthdate = '2001-06-06' WHERE employee_internal_id = '70681113197'; -- Polyanna Marques
UPDATE profiles SET birthdate = '1991-06-10' WHERE employee_internal_id = '03317577100'; -- Bruno Silva Lima
UPDATE profiles SET birthdate = '1999-07-08' WHERE employee_internal_id = '70446930164'; -- Victoria Benigno
UPDATE profiles SET birthdate = '1996-07-13' WHERE employee_internal_id = '70191709190'; -- Geovana Caroline
UPDATE profiles SET birthdate = '1989-07-16' WHERE employee_internal_id = '03294780109'; -- Wanderson Braga
UPDATE profiles SET birthdate = '1990-07-17' WHERE employee_internal_id = '03657747150'; -- Douglas Carrijo Pena
UPDATE profiles SET birthdate = '1996-07-21' WHERE employee_internal_id = '05196050124'; -- Antonio Filho
UPDATE profiles SET birthdate = '1997-07-22' WHERE employee_internal_id = '05528697166'; -- Lidia Jabur
UPDATE profiles SET birthdate = '1986-07-24' WHERE employee_internal_id = '01745053107'; -- Diogo Carvalho Rabelo Naves
UPDATE profiles SET birthdate = '1996-07-31' WHERE employee_internal_id = '70202767175'; -- Débora da Silva Barbosa
UPDATE profiles SET birthdate = '1995-08-01' WHERE employee_internal_id = '14538257702'; -- Jamile Ferino
UPDATE profiles SET birthdate = '1993-08-21' WHERE employee_internal_id = '03811842188'; -- Bruna Cardoso Braga
UPDATE profiles SET birthdate = '1995-09-09' WHERE employee_internal_id = '04767229189'; -- Ezequiel Abreu
UPDATE profiles SET birthdate = '1995-09-09' WHERE employee_internal_id = '04585856102'; -- Matheus Ricardo
UPDATE profiles SET birthdate = '1987-09-12' WHERE employee_internal_id = '01544494157'; -- Thayna Ribeiro de Andrade
UPDATE profiles SET birthdate = '1990-09-17' WHERE employee_internal_id = '03309806103'; -- Vanderson Barbosa
UPDATE profiles SET birthdate = '1993-09-18' WHERE employee_internal_id = '04208446196'; -- Johnatas Sousa
UPDATE profiles SET birthdate = '1986-09-26' WHERE employee_internal_id = '02039879188'; -- Mariana Sena
UPDATE profiles SET birthdate = '1989-09-28' WHERE employee_internal_id = '01966698127'; -- Halana Alves
UPDATE profiles SET birthdate = '1983-10-09' WHERE employee_internal_id = '99395690178'; -- Viviane Nelson
UPDATE profiles SET birthdate = '1988-10-14' WHERE employee_internal_id = '02657822100'; -- Renatho Nobre Candido de Oliveira
UPDATE profiles SET birthdate = '1991-10-21' WHERE employee_internal_id = '04629766103'; -- Iago Matos
UPDATE profiles SET birthdate = '1998-11-02' WHERE employee_internal_id = '70223176150'; -- Witor Sather Santos de Queiroz
UPDATE profiles SET birthdate = '1990-11-04' WHERE employee_internal_id = '03881044140'; -- Rodrigo Pereira Sardinha
UPDATE profiles SET birthdate = '1987-11-06' WHERE employee_internal_id = '01044708107'; -- Kelvin Cantarelli
UPDATE profiles SET birthdate = '1974-11-17' WHERE employee_internal_id = '65011198120'; -- Arlete Madalena Marciano Santiago De Oliveira
UPDATE profiles SET birthdate = '1984-12-08' WHERE employee_internal_id = '01501858122'; -- Ana Oliveira
UPDATE profiles SET birthdate = '2001-12-10' WHERE employee_internal_id = '00621233196'; -- Thiago Bastos de Oliveira
UPDATE profiles SET birthdate = '1991-12-15' WHERE employee_internal_id = '04134139180'; -- Luisa Helena Kutz
UPDATE profiles SET birthdate = '1987-12-16' WHERE employee_internal_id = '01976191181'; -- Ana Neres
UPDATE profiles SET birthdate = '1990-12-26' WHERE employee_internal_id = '03848548186'; -- Mario Junio
UPDATE profiles SET birthdate = '1986-12-27' WHERE employee_internal_id = '00902408127'; -- Diogo Ignacio Amorim

-- Step 3: Verify results
SELECT
  full_name,
  employee_internal_id,
  birthdate,
  EXTRACT(MONTH FROM birthdate) AS birth_month,
  EXTRACT(DAY   FROM birthdate) AS birth_day
FROM profiles
WHERE birthdate IS NOT NULL
ORDER BY birth_month, birth_day;
