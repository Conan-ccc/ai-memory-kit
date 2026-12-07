@echo off
rem Wrapper: vault-search [--config F] [--vault D] "query" ^| index ^| status ^| search "query"
rem Set AMK_PYTHON to the full path of python.exe if "py -3" is not available (spaces are fine).
if defined AMK_PYTHON (
  "%AMK_PYTHON%" "%~dp0../tools/vault_search.py" %*
) else (
  py -3 "%~dp0../tools/vault_search.py" %*
)
exit /b %errorlevel%
