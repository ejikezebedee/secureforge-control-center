# Security Boundaries

SecureForge is not an offensive security tool.

It scans only local project folders supplied by an authenticated local operator. URLs and external targets are rejected. Suspicious code patterns are reported as findings and are not executed. Secret-like values are redacted in output.

The scanner does not delete files. Remediation is tracked as workflow state and guidance; operators perform code changes themselves.
