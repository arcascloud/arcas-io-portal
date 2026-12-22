import { Component, HostListener, computed, signal } from '@angular/core';

interface PasoTutorial {
  titulo: string;
  nav: string;
  say: string;
  code: string[];
  warnTitulo: string;
  warn: string;
}

function lineas(code: string): string[] {
  return code.split('\n');
}

const PASOS: readonly PasoTutorial[] = [
  {
    titulo: 'El mapa: tres piezas dentro de un solo JSON',
    nav: 'El mapa: tres piezas dentro de un solo JSON',
    say: 'La factura firmada es el comprobante más un bloque llamado firmaElectronica. Ese bloque tiene tres piezas: protected dice quién firma y cuándo, header guarda las pruebas para validar años después, y signature es la firma matemática.',
    code: lineas(String.raw`{
  ...comprobante,                 // 1. datos tributarios
  "firmaElectronica": {
    "protected": "…",             // 2. identidad del firmante (x5c, sigT)
    "header": { "etsiU": [ … ] }, // 3. sello de tiempo y revocación (LTV)
    "signature": "…"              // firma RS256 sobre protected + payload
  }
}`),
    warnTitulo: 'Confirma con el protocolo',
    warn: 'El ejemplo que recibimos pone sigTst, xVals y rVals directo en header. El estándar JAdES (ETSI TS 119 182-1) los agrupa en el arreglo etsiU.',
  },
  {
    titulo: 'Paso 1: el payload con los datos tributarios',
    nav: 'el payload con los datos tributarios',
    say: 'Primero arma la cabecera de la factura y los ítems. Respeta nombres, tipos y formato exactos: el dinero como texto con dos decimales y las fechas en ISO. Cualquier cambio después de firmar invalida todo.',
    code: lineas(String.raw`{
  "cai": "<CAI asignado por el SAR>",
  "rangoDesde": "000-001-01-00120001",
  "rangoHasta": "000-001-01-00127000",
  "fechalimite": "2026-12-31",
  "fechaEmisionfactura": "2026-11-18",
  "rtn_obligado": "05019015748557",
  "nrofactura": 120068,
  "subTotal": "570.00", "impuesto": "74.35",
  "descuento": "0.00", "total": "644.35",
  "items": [{ "codbarra": "7501234567890", "cantidad": "2.00",
              "precioventa": "250.00", "impuesto": "65.22",
              "subTotal": "500.00", "descuento": "0.00" }]
}`),
    warnTitulo: 'Valida antes de firmar',
    warn: 'Totales cuadrados con los ítems, nrofactura dentro del rango, fecha dentro de fechalimite. Firmar un dato incorrecto lo deja incorrecto para siempre.',
  },
  {
    titulo: 'Paso 2: fijar los bytes exactos que se firman',
    nav: 'fijar los bytes exactos que se firman',
    say: 'Una firma protege bytes, no objetos. Dos JSON equivalentes con distinto orden de llaves dan firmas distintas. Canonicaliza el comprobante sin el bloque de firma y conviértelo a base64url.',
    code: lineas(String.raw`const { firmaElectronica, ...comprobante } = factura; // se firma SIN la firma
const canonico   = canonicalize(comprobante);         // RFC 8785 (JCS)
const payloadB64 = Buffer.from(canonico, 'utf8').toString('base64url');`),
    warnTitulo: 'Confirma con el protocolo',
    warn: 'El ejemplo no dice cómo se serializa el payload. JCS es una suposición razonable, pero debe confirmarse antes de producción.',
  },
  {
    titulo: 'Paso 3: el objeto protected con el certificado (x5c)',
    nav: 'el objeto protected con el certificado (x5c)',
    say: 'Aquí va la identidad del firmante. La cadena de certificados X.509 va en x5c, en base64 estándar y con el certificado de la empresa primero. Estos campos quedan cubiertos por la firma, nadie puede cambiarlos después.',
    code: lineas(String.raw`const cert = new X509Certificate(pemEmpresa);
const protegido = {
  alg: 'RS256', typ: 'jose+json', cty: 'application/json',
  'x5t#S256': createHash('sha256').update(cert.raw).digest('base64url'),
  sigT: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  x5c: [cert.raw, ...intermedias].map(c => c.toString('base64')),
  crit: ['sigT'],
};
const protectedB64 = Buffer.from(JSON.stringify(protegido)).toString('base64url');`),
    warnTitulo: 'Detalles que fallan',
    warn: 'En RFC 7515, protected viaja como cadena base64url, no como objeto. Además, un SHA-256 en base64url mide 43 caracteres; el valor de ejemplo recibido es más corto. JAdES exige crit con sigT.',
  },
  {
    titulo: 'Paso 4: la firma criptográfica (signature)',
    nav: 'la firma criptográfica (signature)',
    say: 'La firma se calcula sobre el texto protected, un punto y el payload. Usa la llave privada de la empresa con RSA y SHA-256. La llave nunca sale del servidor, del HSM o de la API del proveedor de certificados.',
    code: [
      'const signingInput = `${protectedB64}.${payloadB64}`;',
      "const signature = sign('RSA-SHA256', Buffer.from(signingInput), llavePrivada)",
      "                    .toString('base64url');",
    ],
    warnTitulo: 'Llave en HSM o nube',
    warn: 'Si el proveedor no entrega el archivo .pfx, reemplaza solo la línea de sign() por la llamada a su API. El resto no cambia.',
  },
  {
    titulo: 'Paso 5: header con sello de tiempo y revocación (LTV)',
    nav: 'header con sello de tiempo y revocación (LTV)',
    say: 'Esto permite validar la firma años después, aunque el certificado haya vencido. Pide un sello de tiempo RFC 3161 a una autoridad TSA, adjunta los certificados de validación y las respuestas OCSP o CRL de ese momento.',
    code: lineas(String.raw`// El sello cubre el texto base64url de la firma
const imprint = createHash('sha256').update(signature, 'ascii').digest();
const tst = await pedirSelloDeTiempo(TSA_URL, imprint);   // RFC 3161, DER

const header = { etsiU: [
  { sigTst: { tstTokens: [{ val: tst.toString('base64') }] } },
  { xVals:  cadena.map(c => ({ x509Cert: c.toString('base64') })) },
  { rVals:  { ocspVals: [ocspB64], crlVals: [crlB64] } },
] };`),
    warnTitulo: 'Antes de construirlo',
    warn: 'Confirma si el SAR exige TSA y OCSP/CRL, y cuáles TSA acepta. El OCSP se consulta en la URL del certificado y la CRL en su punto de distribución.',
  },
  {
    titulo: 'Paso 6: ensamblar y verificar',
    nav: 'ensamblar y verificar',
    say: 'Une comprobante y firma en un solo archivo. Quien reciba la factura debe poder repetir cinco comprobaciones. Si una falla, el documento no es confiable.',
    code: [
      'const firmado = { ...comprobante,',
      '  firmaElectronica: { protected: protectedB64, header, signature } };',
      '',
      '// Verificación (lado receptor)',
      '// 1. quitar firmaElectronica, canonicalizar y comparar con el payload',
      '// 2. verificar RS256 sobre `${protected}.${payload}` con x5c[0]',
      '// 3. validar la cadena x5c contra raíces confiables',
      '// 4. validar tstToken: imprint = sha256(signature) y sigT ≤ hora del sello',
      '// 5. validar OCSP/CRL vigentes a la hora del sello',
    ],
    warnTitulo: 'Prueba negativa obligatoria',
    warn: 'Cambia un solo carácter del total y confirma que la verificación falla. Si pasa, hay un error de canonicalización.',
  },
  {
    titulo: 'Instrucción lista para un LLM',
    nav: 'Instrucción lista para un LLM',
    say: 'Si usas IA para generar el código, dale esta especificación completa y exige pruebas. Así evitas que invente campos o saltos de formato.',
    code: lineas(String.raw`Rol: ingeniero de software. Tarea: implementar en Node.js (TypeScript)
firmarFactura(comprobante) y verificarFactura(json).
Reglas:
- Payload = comprobante sin firmaElectronica, canonicalizado (RFC 8785).
- JWS JSON: protected (base64url) con alg RS256, typ jose+json,
  cty application/json, x5t#S256, sigT, x5c, crit ["sigT"].
- header.etsiU con sigTst (RFC 3161), xVals y rVals (OCSP/CRL).
- Llave detrás de una interfaz SignerProvider (P12, HSM o API).
- No inventes campos; si el protocolo no define algo, dilo y pregunta.
Entrega: código, pruebas (firma válida, payload alterado, cert vencido).`),
    warnTitulo: 'Fuente de verdad',
    warn: 'La fuente de verdad es el protocolo técnico oficial del SAR. Este tutorial sigue JWS (RFC 7515) y JAdES (ETSI TS 119 182-1); donde el ejemplo recibido difiere, gana el protocolo.',
  },
];

interface Recurso {
  label: string;
  url: string;
  tipo: string;
}

const RECURSOS: readonly Recurso[] = [
  {
    label: 'Readme.md',
    url: 'https://github.com/arfloreshn/FirmaDigital/blob/main/README.md',
    tipo: 'Documentación',
  },
  {
    label: 'Facturas Electronica con NodeJ',
    url: 'https://github.com/arfloreshn/FirmaDigital/blob/main/Especificaci%C3%B3n%20T%C3%A9cnica%20de%20Implementaci%C3%B3n.pdf',
    tipo: 'PDF',
  },
  {
    label: 'Firmando documentos con Java 8',
    url: 'https://github.com/arfloreshn/FirmaDigital/blob/main/Guia%20de%20como%20firmar%20documentos%20con%20QR%20y%20Codigo%20de%20barra.pdf',
    tipo: 'PDF',
  },
];

@Component({
  selector: 'app-tutorial-json-factura-firmada',
  templateUrl: './tutorial-json-factura-firmada.html',
  styleUrl: './tutorial-json-factura-firmada.css',
})
export class TutorialJsonFacturaFirmada {
  protected readonly pasos = PASOS;
  protected readonly recursos = RECURSOS;
  protected readonly actual = signal(0);
  protected readonly reproduciendo = signal(false);
  protected readonly narracion = signal(false);
  protected readonly hasTTS = typeof window !== 'undefined' && 'speechSynthesis' in window;
  protected readonly progreso = computed(() => ((this.actual() + 1) / this.pasos.length) * 100);
  private timer: ReturnType<typeof setTimeout> | null = null;

  protected irA(n: number): void {
    this.detener();
    this.ir(n);
  }
  protected anterior(): void {
    this.detener();
    this.ir(this.actual() - 1);
  }
  protected siguiente(): void {
    this.detener();
    this.ir(this.actual() + 1);
  }
  protected alternarReproduccion(): void {
    if (this.reproduciendo()) {
      this.detener();
      return;
    }
    if (this.actual() >= this.pasos.length - 1) this.actual.set(0);
    this.reproduciendo.set(true);
    this.ir(this.actual());
  }
  protected cambiarNarracion(event: Event): void {
    this.narracion.set((event.target as HTMLInputElement).checked);
    if (this.reproduciendo()) this.ir(this.actual());
  }

  @HostListener('document:keydown', ['$event'])
  protected onTecla(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (target?.tagName === 'INPUT') return;
    if (event.key === 'ArrowRight') {
      this.detener();
      this.ir(this.actual() + 1);
    }
    if (event.key === 'ArrowLeft') {
      this.detener();
      this.ir(this.actual() - 1);
    }
    if (event.key === ' ' && target?.tagName !== 'BUTTON') {
      event.preventDefault();
      this.alternarReproduccion();
    }
  }

  private ir(n: number): void {
    this.actual.set(Math.max(0, Math.min(this.pasos.length - 1, n)));
    if (this.hasTTS) speechSynthesis.cancel();
    if (this.reproduciendo()) this.programar();
  }

  private programar(): void {
    if (this.timer) clearTimeout(this.timer);
    const say = this.pasos[this.actual()].say;
    if (this.hasTTS && this.narracion()) {
      const u = new SpeechSynthesisUtterance(say);
      u.lang = 'es-ES';
      u.onend = () => {
        if (this.reproduciendo()) this.avanzar();
      };
      speechSynthesis.speak(u);
    } else {
      const palabras = say.split(/\s+/).length;
      this.timer = setTimeout(() => this.avanzar(), Math.max(9000, palabras * 420 + 4000));
    }
  }

  private avanzar(): void {
    if (this.actual() >= this.pasos.length - 1) {
      this.detener();
      return;
    }
    this.ir(this.actual() + 1);
  }

  private detener(): void {
    this.reproduciendo.set(false);
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.hasTTS) speechSynthesis.cancel();
  }
}
