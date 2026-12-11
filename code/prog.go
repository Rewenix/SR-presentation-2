package main

import (
	"fmt"
	"math/rand"
	"sync"
)

type Barrier struct {
	mu      sync.Mutex
	n       int
	arrived int
	ch      chan struct{}
}

func NewBarrier(n int) Barrier {
	return Barrier{
		n:  n,
		ch: make(chan struct{}),
	}
}

func (b *Barrier) Wait() {
	b.mu.Lock()

	ch := b.ch
	b.arrived++

	if b.arrived == b.n {
		b.arrived = 0
		b.ch = make(chan struct{})
		close(ch)
	}

	b.mu.Unlock()
	<-ch
}

type State struct {
	selected bool
}

type Message struct {
	sourceId int
	state    State
}

type Node struct {
	id           int
	state        State
	nbhdChannels map[int](chan<- Message)
	nbhdState    map[int]State
	msgQueue     <-chan Message
}

type Network struct {
	nodes    []Node
	channels []chan Message
	edges    [][]bool
}

func sendBeacon(v *Node) {
	msg := Message{v.id, v.state}
	for _, out := range v.nbhdChannels {
		out <- msg
	}
}

func receiveBeacon(v *Node) {
	v.nbhdState = make(map[int]State)
	for len(v.msgQueue) > 0 {
		msg := <-v.msgQueue
		v.nbhdState[msg.sourceId] = msg.state
	}
}

func update(v *Node) {
	activate := true
	for id, state := range v.nbhdState {
		if id > v.id && state.selected {
			activate = false
		}
	}
	v.state.selected = activate
}

// continously runs the MIS algorithm until stop is set
func run(v *Node, stop *bool, startSending *Barrier, sendComplete *Barrier, receiveComplete *Barrier, updateComplete *Barrier) {
	for true {
		startSending.Wait()
		if *stop {
			return
		}
		sendBeacon(v)
		sendComplete.Wait()
		receiveBeacon(v)
		receiveComplete.Wait()
		update(v)
		updateComplete.Wait()
	}
}

func makeNetwork(n int) Network {
	res := Network{make([]Node, n), make([]chan Message, n), make([][]bool, n)}
	for i := 0; i < n; i++ {
		res.edges[i] = make([]bool, n)
		res.channels[i] = make(chan Message, n)
		res.nodes[i] = Node{i, State{false}, make(map[int](chan<- Message)), make(map[int]State), res.channels[i]}
	}
	return res
}

func toggleEdge(u int, v int, network *Network) {
	if network.edges[u][v] {
		delete(network.nodes[u].nbhdChannels, v)
		delete(network.nodes[v].nbhdChannels, u)
		network.edges[u][v] = false
		network.edges[v][u] = false
	} else {
		network.nodes[u].nbhdChannels[v] = network.channels[v]
		network.nodes[v].nbhdChannels[u] = network.channels[u]
		network.edges[u][v] = true
		network.edges[v][u] = true
	}
}

// returns true if the currently selected set of vertices forms a MIS
func check(network *Network) bool {
	n := len(network.edges)
	//check if set is independent
	for i := 0; i < n; i++ {
		if !network.nodes[i].state.selected {
			continue
		}
		for j := i + 1; j < n; j++ {
			if !network.nodes[j].state.selected {
				continue
			}
			if network.edges[i][j] {
				return false
			}
		}
	}
	//check if maximal
	for i := 0; i < n; i++ {
		if network.nodes[i].state.selected {
			continue
		}
		selectedNb := false
		for j := i + 1; j < n; j++ {
			if !network.nodes[j].state.selected {
				continue
			}
			if network.edges[i][j] {
				selectedNb = true
			}
		}
		if !selectedNb {
			return false
		}
	}
	return true
}

func printEdges(network *Network) {
	fmt.Println("Current edges")
	for i := 0; i < len(network.edges); i++ {
		for j := 0; j < len(network.edges); j++ {
			if network.edges[i][j] {
				fmt.Print("1")
			} else {
				fmt.Print("0")
			}
		}
		fmt.Println()
	}
}

func printSet(network *Network) {
	fmt.Println("Selected nodes")
	for i := 0; i < len(network.nodes); i++ {
		if network.nodes[i].state.selected {
			fmt.Print(i, " ")
		}
	}
	fmt.Println()
}

func makeLine(n int) Network {
	network := makeNetwork(n)
	for i := 0; i+1 < n; i++ {
		toggleEdge(i, i+1, &network)
	}
	return network
}

// cycle is randomly renumbered
func makeCycle(n int) Network {
	network := makeNetwork(n)
	p := rand.Perm(n)
	for i := 0; i < n; i++ {
		toggleEdge(p[i], p[(i+1)%n], &network)
	}
	return network
}

// line is randomly renumbered
func makeRandomLine(n int) Network {
	network := makeNetwork(n)
	p := rand.Perm(n)
	for i := 0; i+1 < n; i++ {
		toggleEdge(p[i], p[i+1], &network)
	}
	return network
}

// grid with w columns and n/w rows, randomly renumbered
func makeGrid(n int, w int) Network {
	if w <= 0 || n%w != 0 {
		panic("Number of nodes must be divisible by number of columns")
	}
	network := makeNetwork(n)
	p := rand.Perm(n)
	for i := 0; i < n; i++ {
		if i%w+1 < w {
			toggleEdge(p[i], p[i+1], &network)
		}
		if i+w < n {
			toggleEdge(p[i], p[i+w], &network)
		}
	}
	return network
}

// cycle with consecutive ids
func makeOrderedCycle(n int) Network {
	network := makeNetwork(n)
	for i := 0; i < n; i++ {
		toggleEdge(i, (i+1)%n, &network)
	}
	return network
}

// grid with w columns and n/w rows, numbered row by row
func makeOrderedGrid(n int, w int) Network {
	if w <= 0 || n%w != 0 {
		panic("Number of nodes must be divisible by number of columns")
	}
	network := makeNetwork(n)
	for i := 0; i < n; i++ {
		if i%w+1 < w {
			toggleEdge(i, i+1, &network)
		}
		if i+w < n {
			toggleEdge(i, i+w, &network)
		}
	}
	return network
}

// nodes are random points in the unit square, connected if their distance is less than r
func makeGeometric(n int, r float64) Network {
	network := makeNetwork(n)
	x := make([]float64, n)
	y := make([]float64, n)
	for i := 0; i < n; i++ {
		x[i] = rand.Float64()
		y[i] = rand.Float64()
	}
	for i := 0; i < n; i++ {
		for j := i + 1; j < n; j++ {
			dx := x[i] - x[j]
			dy := y[i] - y[j]
			if dx*dx+dy*dy < r*r {
				toggleEdge(i, j, &network)
			}
		}
	}
	return network
}

func makeRandom(n int, m int) Network {
	network := makeNetwork(n)
	if m > n*(n-1)/2 {
		panic("Too many edges")
	}
	for i := 0; i < m; i++ {
		u := rand.Intn(n)
		v := rand.Intn(n)
		for u == v || network.edges[u][v] {
			u = rand.Intn(n)
			v = rand.Intn(n)
		}
		toggleEdge(u, v, &network)
	}
	return network
}

// reads the network shape and returns a generator of networks of this shape
func readShape(n int) func() Network {
	fmt.Println("Select initial network shape")
	fmt.Println("1 - line")
	fmt.Println("2 - cycle")
	fmt.Println("3 - random")
	fmt.Println("4 - randomly numbered line")
	fmt.Println("5 - grid")
	fmt.Println("6 - random geometric")
	fmt.Println("7 - sequentially numbered cycle")
	fmt.Println("8 - sequentially numbered grid")
	var t int
	fmt.Scan(&t)
	if t == 1 {
		return func() Network { return makeLine(n) }
	} else if t == 2 {
		return func() Network { return makeCycle(n) }
	} else if t == 3 {
		fmt.Println("Select number of edges")
		var m int
		fmt.Scan(&m)
		return func() Network { return makeRandom(n, m) }
	} else if t == 4 {
		return func() Network { return makeRandomLine(n) }
	} else if t == 5 {
		fmt.Println("Select number of columns")
		var w int
		fmt.Scan(&w)
		return func() Network { return makeGrid(n, w) }
	} else if t == 6 {
		fmt.Println("Select connection radius")
		var r float64
		fmt.Scan(&r)
		return func() Network { return makeGeometric(n, r) }
	} else if t == 7 {
		return func() Network { return makeOrderedCycle(n) }
	} else if t == 8 {
		fmt.Println("Select number of columns")
		var w int
		fmt.Scan(&w)
		return func() Network { return makeOrderedGrid(n, w) }
	}
	panic("Unsupported network shape")
}

func interactive() {
	fmt.Println("Number of nodes")
	var n int
	fmt.Scan(&n)
	network := readShape(n)()
	printEdges(&network)
	printSet(&network)
	stop := false
	startSending := NewBarrier(n + 1)
	sendComplete := NewBarrier(n + 1)
	receiveComplete := NewBarrier(n + 1)
	updateComplete := NewBarrier(n + 1)
	for i := 0; i < n; i++ {
		go run(&network.nodes[i], &stop, &startSending, &sendComplete, &receiveComplete, &updateComplete)
	}
	for true {
		cnt := 0
		for !check(&network) {
			startSending.Wait()
			sendComplete.Wait()
			receiveComplete.Wait()
			updateComplete.Wait()
			printSet(&network)
			cnt++
		}
		fmt.Println("Independent set fixed in ", cnt, " rounds")
		fmt.Println("Input number of edges to toggle")
		var m int
		fmt.Scan(&m)
		for i := 0; i < m; i++ {
			var u, v int
			fmt.Scan(&u, &v)
			if u == v || u < 0 || v < 0 || u >= n || v >= n {
				panic("Invalid edge")
			}
			toggleEdge(u, v, &network)
		}
		printEdges(&network)
	}
}

// measures the average number of rounds to stabilization from the initial state
// (no node selected) over many independently generated networks
func experiment() {
	fmt.Println("Number of nodes")
	var n int
	fmt.Scan(&n)
	generate := readShape(n)
	fmt.Println("Number of trials")
	var trials int
	fmt.Scan(&trials)
	if trials <= 0 {
		panic("Invalid number of trials")
	}
	total, minCnt, maxCnt := 0, n+1, 0
	for i := 0; i < trials; i++ {
		network := generate()
		stop := false
		startSending := NewBarrier(n + 1)
		sendComplete := NewBarrier(n + 1)
		receiveComplete := NewBarrier(n + 1)
		updateComplete := NewBarrier(n + 1)
		for i := 0; i < n; i++ {
			go run(&network.nodes[i], &stop, &startSending, &sendComplete, &receiveComplete, &updateComplete)
		}
		cnt := 0
		for !check(&network) {
			startSending.Wait()
			sendComplete.Wait()
			receiveComplete.Wait()
			updateComplete.Wait()
			cnt++
		}
		// terminate node goroutines
		stop = true
		startSending.Wait()
		total += cnt
		minCnt = min(minCnt, cnt)
		maxCnt = max(maxCnt, cnt)
	}
	fmt.Printf("Average number of rounds: %.2f (min %d, max %d, %d trials)\n",
		float64(total)/float64(trials), minCnt, maxCnt, trials)
}

func main() {
	fmt.Println("Select mode")
	fmt.Println("1 - interactive")
	fmt.Println("2 - average number of rounds to stabilization")
	var mode int
	fmt.Scan(&mode)
	if mode == 1 {
		interactive()
	} else if mode == 2 {
		experiment()
	} else {
		panic("Unsupported mode")
	}
}
