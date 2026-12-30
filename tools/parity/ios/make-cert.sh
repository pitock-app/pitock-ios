#!/usr/bin/env bash
# Crea una CA e un certificato per localhost, usa e getta. Uso: make-cert.sh <cartella fuori dal repo>
set -euo pipefail
out="${1:?cartella di destinazione mancante}"
mkdir -p "$out"
cd "$out"
umask 077

cat > ca.cnf <<CNF
[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = Pitock CA di prova
[ext]
basicConstraints = critical, CA:TRUE
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
CNF

cat > leaf.cnf <<CNF
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = DNS:localhost, IP:127.0.0.1, IP:::1
CNF

openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 7 -keyout ca.key -out ca.pem -config ca.cnf
openssl req -newkey rsa:2048 -sha256 -nodes -keyout server.key -out server.csr -subj "/CN=localhost"
openssl x509 -req -in server.csr -CA ca.pem -CAkey ca.key -CAcreateserial -sha256 -days 7 \
  -extfile leaf.cnf -out server.pem
# La chiave della CA non serve più.
rm ca.key server.csr
