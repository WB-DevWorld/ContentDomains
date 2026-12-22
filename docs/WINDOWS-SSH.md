# Windows OpenSSH access for Cursor

The owner corrected the access details on 9 December 2026. Use these existing
keys and administrator accounts (user names in the private operator record); they supersede the earlier ubuntu login instructions.

| Environment | SSH command | Public application |
| --- | --- | --- |
| Staging | `ssh -i <staging-key> <admin-user>@<staging-host>` | staging.matlao.com |
| Production | `ssh -i <production-key> <admin-user>@<production-host>` | matlao.com |

The host addresses and key file names are kept in the private operator record,
not in this public repository.

Cursor already has access to these hosts according to the owner. Test the
existing access first when host work resumes. This documentation correction did
not test either connection. Key paths refer to the operator's local device; a
separate environment does not automatically have these keys. No server password,
private key, B2 key or identity client
secret should be copied into chat, a Cursor prompt, a commit or a screenshot.

**ssh-agent unlocks and holds private SSH keys. It does not store a server
account password.** An encrypted private key can be unlocked interactively
through ssh-add; the terminal asks for its passphrase.

## Existing keys

Open PowerShell **as Administrator** once to enable the Windows service:

```powershell
Get-Service ssh-agent | Set-Service -StartupType Automatic
Start-Service ssh-agent
Get-Service ssh-agent
```

Then use a normal PowerShell terminal under the same Windows account that runs
Cursor. Load the existing keys for the environments you will operate. Do not
generate a replacement key if the current one already works.

```powershell
ssh-add "$env:USERPROFILE\.ssh\<staging-key>"
ssh-add "$env:USERPROFILE\.ssh\<production-key>"
ssh-add -l
ssh -i "$env:USERPROFILE\.ssh\<staging-key>" -o IdentitiesOnly=yes -o BatchMode=yes <admin-user>@<staging-host> "whoami"
ssh -i "$env:USERPROFILE\.ssh\<production-key>" -o IdentitiesOnly=yes -o BatchMode=yes <admin-user>@<production-host> "whoami"
```

Both remote identity checks should print the expected administrator user. On a first-ever connection,
verify the server's host-key fingerprint through its provider console, then
complete an interactive SSH connection before the BatchMode check. Never solve
a host-key warning by disabling checking.

If Cursor's terminal cannot use a key that works in PowerShell, inspect
Get-Command ssh and ensure it uses the intended Windows OpenSSH client under the
same Windows user. WSL and a remote development container do not automatically
share the Windows agent. Configure that environment deliberately; do not copy a
private key into the repository or enable blanket agent forwarding.

Optional aliases in the existing user SSH config (append; do not overwrite):

```sshconfig
Host matlao-staging
    HostName <staging-host>
    User <admin-user>
    IdentityFile <staging-key>
    IdentitiesOnly yes
    ForwardAgent no

Host matlao-production
    HostName <production-host>
    User <admin-user>
    IdentityFile <production-key>
    IdentitiesOnly yes
    ForwardAgent no
```

Source: [Microsoft OpenSSH key management](https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh_keymanagement).

