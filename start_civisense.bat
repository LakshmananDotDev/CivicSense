@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"

set "ROOT=%CD%"
set "OLLAMA_EXE=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
set "AI_PY=%ROOT%\civisense-ai\.venv\Scripts\python.exe"
if not defined CIVISENSE_LLM_MODEL set "CIVISENSE_LLM_MODEL=llama3.2"
REM OpenBLAS reserves a buffer per CPU thread (16 here) and fails when RAM is tight.
if not defined OPENBLAS_NUM_THREADS set "OPENBLAS_NUM_THREADS=1"

echo ============================================================
echo   CiviSense - starting every service
echo   Postgres 5432 . Ollama 11434 . AI 8001 . API 8081 . UI 5173
echo ============================================================
echo.

REM ---------- 0. Postgres (must already be installed as a service) ----------
netstat -an | findstr "LISTENING" | findstr ":5432" >nul
if errorlevel 1 (
    echo [0/4] WARNING: nothing is listening on port 5432.
    echo       Start your PostgreSQL service, the API cannot run without it.
) else (
    echo [0/4] PostgreSQL is listening on 5432.
)

REM ---------- 1. Ollama (only needed for what has no cloud key) ----------
set "CLOUD_LLM="
set "CLOUD_EMBED="
if exist "%ROOT%\civisense-ai\.env" (
    for /f "usebackq eol=# tokens=1,* delims==" %%A in ("%ROOT%\civisense-ai\.env") do (
        if /i "%%A"=="GROQ_API_KEY" if not "%%B"=="" set "CLOUD_LLM=1"
        if /i "%%A"=="GEMINI_API_KEY" if not "%%B"=="" set "CLOUD_EMBED=1"
    )
)
if defined CLOUD_LLM if defined CLOUD_EMBED (
    echo [1/4] Groq and Gemini keys found - all AI runs in the cloud, Ollama not needed.
    goto :after_ollama
)
if defined CLOUD_LLM echo [1/4] Groq key found for the LLM. Ollama is still used for policy search
if defined CLOUD_LLM echo       until GEMINI_API_KEY is added to civisense-ai\.env.

where ollama >nul 2>&1
if not errorlevel 1 set "OLLAMA_EXE=ollama"

curl -s -m 2 -o nul "http://localhost:11434/api/tags"
if not errorlevel 1 (
    echo [1/4] Ollama is already running.
) else (
    if not exist "%OLLAMA_EXE%" if /i not "%OLLAMA_EXE%"=="ollama" (
        echo [1/4] ERROR: Ollama not found at "%OLLAMA_EXE%".
        echo       Install it from https://ollama.com/download, then run this script again.
        goto :fail
    )
    echo [1/4] Starting Ollama...
    start "CiviSense Ollama" /min "%OLLAMA_EXE%" serve
    call :wait_for_http "http://localhost:11434/api/tags" 40 "Ollama"
    if errorlevel 1 (
        echo [1/4] ERROR: Ollama did not answer on port 11434.
        goto :fail
    )
)

REM Query the already-running Ollama service instead of executing its binary.
REM This also works when Ollama is hosted by a separate Windows user/service.
curl -s -m 5 "http://localhost:11434/api/tags" | findstr /i "%CIVISENSE_LLM_MODEL%" >nul
if not errorlevel 1 set "HAS_LLM=1"
curl -s -m 5 "http://localhost:11434/api/tags" | findstr /i "nomic-embed-text" >nul
if not errorlevel 1 set "HAS_EMBED=1"
if not defined CLOUD_LLM if not defined HAS_LLM (
    echo       WARNING: model %CIVISENSE_LLM_MODEL% is missing - run: ollama pull %CIVISENSE_LLM_MODEL%
)
if not defined HAS_EMBED (
    echo       WARNING: model nomic-embed-text is missing - run: ollama pull nomic-embed-text
)
:after_ollama

REM ---------- 2. AI service (FastAPI + ChromaDB) ----------
if not exist "%AI_PY%" (
    set "AI_PY=%ROOT%\civisense-ai\venv\Scripts\python.exe"
)
if not exist "%AI_PY%" (
    echo [2/4] ERROR: no Python environment found for civisense-ai.
    echo       Create it once with:
    echo         cd civisense-ai
    echo         uv venv --python 3.11 .venv
    echo         uv pip install -r requirements.txt
    goto :fail
)

curl -s -m 2 -o nul "http://localhost:8001/health"
if not errorlevel 1 (
    echo [2/4] AI service is already running on 8001.
) else (
    echo [2/4] Starting AI service on 8001...
    start "CiviSense AI Service" /D "%ROOT%\civisense-ai" "%AI_PY%" -m uvicorn api:app --host 127.0.0.1 --port 8001
    call :wait_for_http "http://localhost:8001/health" 60 "AI service"
    if errorlevel 1 (
        echo [2/4] ERROR: AI service did not come up. Run it by hand to see the error:
        echo         cd civisense-ai ^&^& .venv\Scripts\python.exe -m uvicorn api:app --port 8001
        goto :fail
    )
)

REM ---------- 3. Spring Boot backend ----------
curl -s -m 2 -o nul "http://localhost:8081/api/public/wards"
if not errorlevel 1 (
    echo [3/4] Backend is already running on 8081.
) else (
    echo [3/4] Starting Spring Boot backend on 8081...
    start "CiviSense Backend" /D "%ROOT%\civisense-backend" cmd /k ""%ROOT%\civisense-backend\mvnw.cmd" %CIVISENSE_MVN_ARGS% spring-boot:run"
    call :wait_for_http "http://localhost:8081/api/public/wards" 120 "backend"
    if errorlevel 1 (
        echo [3/4] ERROR: backend did not answer on 8081 - check the "CiviSense Backend" window.
        goto :fail
    )
)

REM ---------- 4. React frontend ----------
curl -s -m 2 -o nul "http://localhost:5173/"
if not errorlevel 1 (
    echo [4/4] Frontend is already running on 5173.
) else (
    echo [4/4] Starting the React frontend on 5173...
    start "CiviSense Frontend" /D "%ROOT%\civisense-frontend" cmd /k "npm run dev"
    call :wait_for_http "http://localhost:5173/" 90 "frontend"
    if errorlevel 1 (
        echo [4/4] ERROR: frontend did not answer on 5173 - run "npm install" in civisense-frontend.
        goto :fail
    )
)

echo.
echo ------------------------------------------------------------
echo   CiviSense is up.
echo     App      : http://localhost:5173
echo     API      : http://localhost:8081
echo     AI docs  : http://localhost:8001/docs
echo.
echo   Accounts seeded in dev: admin@civisense.com / admin123
echo                          officer@civisense.com / officer123
echo   Keep the "CiviSense Backend", "CiviSense AI Service",
echo   "CiviSense Frontend" and "CiviSense Ollama" windows open.
echo ------------------------------------------------------------
goto :eof

REM ---------- helpers ----------
:wait_for_http
REM %1 = url, %2 = attempts (2s each), %3 = friendly name
setlocal EnableDelayedExpansion
for /l %%I in (1,1,%~2) do (
    curl -s -m 2 -o nul "%~1"
    if not errorlevel 1 (
        if /i not "%~3"=="Ollama" echo       %~3 is answering.
        endlocal
        exit /b 0
    )
    if %%I LSS %~2 ping -n 3 127.0.0.1 >nul
)
endlocal
exit /b 1

:fail
echo.
echo Startup stopped early. Fix the problem above and run this script again.
echo Press any key to close.
pause >nul
exit /b 1
