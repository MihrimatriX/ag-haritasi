// Sanal Wi-Fi: her bandın tek bir havası vardır, aynı anda tek cihaz konuşur. Kernel'de netem ve mac80211_hwsim olmadığında
// Wi-Fi'nin iki temel davranışını verir: paylaşılan hava süresi ve oynak gecikme.
// Kullanım: hava <bant> <istasyon>:<Mbps>[:uyku] ...   Her istasyon için i-<ad> (cihaz ucu) ve m-<ad> (modem ucu) TAP kartı açar.
package main

import (
	"fmt"
	"math/rand"
	"os"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

const (
	kuyruk   = 400                     // yön başına çerçeve
	demet    = 3 * time.Millisecond    // tek konuşmada en çok hava süresi (A-MPDU)
	cekisme  = 120 * time.Microsecond  // sıra bekleme ve onay
	uykudan  = 200 * time.Millisecond  // bu kadar susan cihaz uyumuş sayılır
	uykuEnCok = 9                      // ms
)

type yon struct {
	giris, cikis *os.File
	mbps         float64
	uyur         bool
	q            chan []byte
	son          time.Time
}

func tap(ad string) *os.File {
	fd, err := syscall.Open("/dev/net/tun", syscall.O_RDWR|syscall.O_NONBLOCK, 0)
	if err != nil {
		panic(err)
	}
	var r [40]byte
	copy(r[:15], ad)
	*(*uint16)(unsafe.Pointer(&r[16])) = 0x0002 | 0x1000 // IFF_TAP | IFF_NO_PI
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, uintptr(fd), 0x400454ca, uintptr(unsafe.Pointer(&r[0]))); e != 0 {
		panic(e)
	}
	return os.NewFile(uintptr(fd), ad)
}

func main() {
	bant := os.Args[1]
	uyandir := make(chan struct{}, 1)
	var yonler []*yon
	for _, a := range os.Args[2:] {
		p := strings.Split(a, ":")
		mbps, _ := strconv.ParseFloat(p[1], 64)
		uyur := len(p) > 2
		i, m := tap("i-"+p[0]), tap("m-"+p[0])
		yonler = append(yonler, &yon{giris: i, cikis: m, mbps: mbps, q: make(chan []byte, kuyruk)}, &yon{giris: m, cikis: i, mbps: mbps, uyur: uyur, q: make(chan []byte, kuyruk)})
	}
	for _, y := range yonler {
		go func() {
			b := make([]byte, 2048)
			for {
				n, err := y.giris.Read(b)
				if err != nil {
					time.Sleep(20 * time.Millisecond)
					continue
				}
				c := append([]byte(nil), b[:n]...)
				select {
				case y.q <- c:
					select {
					case uyandir <- struct{}{}:
					default:
					}
				default: // kuyruk dolu, çerçeve düşer
				}
			}
		}()
	}
	fmt.Println("hazir", bant)
	for {
		calisti := false
		for _, y := range yonler {
			if len(y.q) == 0 {
				continue
			}
			calisti = true
			bas := time.Now()
			sure := cekisme + time.Duration(rand.Float64()*float64(1500*time.Microsecond))
			if y.uyur && bas.Sub(y.son) > uykudan {
				sure += time.Duration(rand.Intn(uykuEnCok*1000)) * time.Microsecond
			}
			// Oynaklık gecikmedir, hava süresi değil: hava doluyken ötekilerin süresini yemesin.
			dolu := 0
			for _, z := range yonler {
				dolu += len(z.q)
			}
			if dolu > 4 {
				sure = cekisme
			}
			var parti [][]byte
			var hava time.Duration
			for len(y.q) > 0 && hava < demet {
				c := <-y.q
				parti = append(parti, c)
				hava += time.Duration(float64(len(c)+24) * 8 / y.mbps * 1000)
			}
			bekle(bas.Add(sure + hava))
			for _, c := range parti {
				y.cikis.Write(c)
			}
			y.son = time.Now()
		}
		if !calisti {
			<-uyandir
		}
	}
}

// time.Sleep yarım milisaniyeye varan sapma yapar; son dilimi dönerek bekle.
func bekle(t time.Time) {
	if d := time.Until(t) - 150*time.Microsecond; d > 0 {
		time.Sleep(d)
	}
	for time.Now().Before(t) {
	}
}
