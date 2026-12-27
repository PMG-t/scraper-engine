@echo off
cd /d "E:\iam\scraper-engine\scraper-studio" || goto :errore
call ".venv\Scripts\activate.bat" || goto :errore
py -m studio
if errorlevel 1 goto :errore
exit /b 0

:errore
echo.
echo Errore durante l'avvio di Scraper Studio.
pause
exit /b 1
