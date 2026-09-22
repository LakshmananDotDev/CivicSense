@echo off
echo Starting CiviSense Services...

echo Starting Spring Boot Backend on port 8081...
start "CiviSense Backend" cmd /k "cd civisense-backend && mvnw.cmd spring-boot:run"

echo Starting AI Microservice on port 8001...
start "CiviSense AI" cmd /k "cd civisense-ai && .\venv\Scripts\activate && uvicorn api:app --port 8001"

echo Starting React Frontend on port 5173...
start "CiviSense Frontend" cmd /k "cd civisense-frontend && npm run dev"

echo.
echo ==============================================
echo All services have been launched in new windows!
echo ==============================================
echo.
echo Please wait a moment for everything to boot up, then access:
echo Frontend (App): http://localhost:5173
echo.
echo Note: To stop the project, simply close the three new command prompt windows.
echo.
pause
