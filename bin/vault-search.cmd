@echo off
rem Wrapper: vault-search "query" ^| vault-search index ^| vault-search status
rem Set AMK_PYTHON to a python.exe path if "py -3" is not available.
set "PY=%AMK_PYTHON%"
if "%PY%"=="" set "PY=py -3"
if /i "%~1"=="index" goto run
if /i "%~1"=="status" goto run
if /i "%~1"=="search" goto run
if "%~1"=="" (echo usage: vault-search "query" ^| index ^| status & exit /b 1)
%PY% "%~dp0../tools/vault_search.py" search %*
exit /b %errorlevel%
:run
%PY% "%~dp0../tools/vault_search.py" %*
