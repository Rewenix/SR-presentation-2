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

// continously runs the MIS algorithm
func run(v *Node, startSending *Barrier, sendComplete *Barrier, receiveComplete *Barrier, updateComplete *Barrier) {
	for true {
		startSending.Wait()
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

func makeRandom(n int, m int) Network {
	network := makeNetwork(n)
	for i := 0; i < n; i++ {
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

func main() {
	fmt.Println("Number of nodes")
	var n int
	fmt.Scan(&n)
	fmt.Println("Select initial network shape")
	fmt.Println("1 - line")
	fmt.Println("2 - cycle")
	fmt.Println("3 - random")
	var t int
	fmt.Scan(&t)
	var network Network
	if t == 1 {
		network = makeLine(n)
	} else if t == 2 {
		network = makeCycle(n)
	} else if t == 3 {
		fmt.Println("Select number of edges")
		var m int
		fmt.Scan(&m)
		network = makeRandom(n, m)
	} else {
		panic("Unsupported network shape")
	}
	printEdges(&network)
	printSet(&network)
	startSending := NewBarrier(n + 1)
	sendComplete := NewBarrier(n + 1)
	receiveComplete := NewBarrier(n + 1)
	updateComplete := NewBarrier(n + 1)
	for i := 0; i < n; i++ {
		go run(&network.nodes[i], &startSending, &sendComplete, &receiveComplete, &updateComplete)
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
